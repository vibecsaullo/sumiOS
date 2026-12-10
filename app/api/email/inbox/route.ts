import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  getInitialMockMessages,
  getCachedEmailMessages,
  saveCachedEmailMessages,
  applyOverridesToMessages,
} from "@/lib/email/store";
import { fetchGoogleInboxMessages, isGmailAuthError, syncGoogleHistoryDelta } from "@/lib/email/google";
import { fetchMicrosoftInboxMessages } from "@/lib/email/microsoft";
import { EmailFolder, EmailMessage, UserEmailConnection } from "@/lib/email/types";
import {
  applyThreadStatesToMessages,
  cancelSnoozeAndFollowUpOnClientReplyInDb,
  ensureEmailAccountInDb,
  getAccountHistoryIdInDb,
  getFolderCountsFromDb,
  listAwaitingReplyThreadIdsInDb,
  listDraftsFromDb,
  listScheduledEmailsFromDb,
  updateAccountHistoryIdInDb,
  wakeDueSnoozedThreadsInDb,
} from "@/lib/email/repository";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const { searchParams } = new URL(req.url);
    const folderParam = (searchParams.get("folder") || "inbox") as EmailFolder;
    const requestedEmail = searchParams.get("email");
    const pageToken = searchParams.get("pageToken") || undefined;
    const cacheOnly = searchParams.get("cacheOnly") === "true";

    const allAccounts = await getConnectedAccounts(userId);
    let targetAccount = await getActiveAccount(userId);

    if (requestedEmail) {
      const match = allAccounts.find(
        (a) => a.email.toLowerCase() === requestedEmail.toLowerCase()
      );
      if (match) targetAccount = match;
    }

    if (!targetAccount) {
      return NextResponse.json(
        { error: "Nenhuma conta de e-mail conectada", connected: false },
        { status: 401 }
      );
    }

    // Se solicitado apenas o cache local para exibição instantânea (< 15ms)
    if (cacheOnly) {
      const cached = getCachedEmailMessages(targetAccount.email, folderParam);
      return NextResponse.json({
        success: true,
        connected: true,
        fromDiskCache: true,
        hasCache: Boolean(cached && cached.messages.length > 0),
        email: targetAccount.email,
        provider: targetAccount.provider,
        folder: folderParam,
        messages: cached?.messages || [],
        nextPageToken: cached?.nextPageToken,
      });
    }

    const conn: UserEmailConnection = {
      id: targetAccount.id,
      userId,
      provider: targetAccount.provider,
      emailAddress: targetAccount.email,
      accessToken: targetAccount.tokens.accessToken,
      refreshToken: targetAccount.tokens.refreshToken,
      expiresAt: targetAccount.tokens.expiresAt,
      createdAt: targetAccount.createdAt || new Date().toISOString(),
    };

    let messages: EmailMessage[] = [];
    let nextPageToken: string | undefined = undefined;
    let isCachedFallback = false;

    const dbAcc = await ensureEmailAccountInDb(userId, targetAccount);
    if (dbAcc?.accountId) {
      await wakeDueSnoozedThreadsInDb(dbAcc.accountId);
    }

    const counts = dbAcc?.accountId
      ? await getFolderCountsFromDb(dbAcc.accountId)
      : { drafts: 0, scheduled: 0, snoozed: 0, awaitingReply: 0 };

    if (folderParam === "scheduled" && dbAcc?.accountId) {
      const scheduled = await listScheduledEmailsFromDb(dbAcc.accountId, false);
      const mapped: EmailMessage[] = scheduled.map((s) => ({
        id: s.id,
        threadId: s.threadId || s.id,
        from: conn.emailAddress,
        to: s.to,
        cc: s.cc,
        bcc: s.bcc,
        subject: s.subject,
        snippet: s.body.slice(0, 120),
        body: s.body,
        bodyHtml: s.bodyHtml,
        date: new Date(s.scheduledAt).toLocaleString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
        scheduledAt: s.scheduledAt,
        isRead: true,
        bodyLoaded: true,
        folder: "scheduled",
        provider: conn.provider,
      }));
      return NextResponse.json({
        success: true,
        connected: true,
        email: targetAccount.email,
        provider: targetAccount.provider,
        folder: folderParam,
        messages: mapped,
      });
    }

    if (folderParam === "drafts" && dbAcc?.accountId) {
      const drafts = await listDraftsFromDb(dbAcc.accountId);
      if (drafts.length > 0) {
        return NextResponse.json({
          success: true,
          connected: true,
          email: targetAccount.email,
          provider: targetAccount.provider,
          folder: folderParam,
          messages: drafts,
        });
      }
    }

    if (!conn.accessToken.startsWith("mock_")) {
      try {
        if (conn.provider === "google") {
          const res = await fetchGoogleInboxMessages(conn, 15, folderParam, pageToken);
          messages = applyOverridesToMessages(conn.emailAddress, folderParam, res.messages);
          nextPageToken = res.nextPageToken;
        } else {
          const msMsgs = await fetchMicrosoftInboxMessages(conn, 15, folderParam);
          messages = applyOverridesToMessages(conn.emailAddress, folderParam, msMsgs);
        }

        if (dbAcc?.accountId) {
          if (conn.provider === "google" && folderParam === "inbox") {
            try {
              const prevHist = await getAccountHistoryIdInDb(dbAcc.accountId);
              const delta = await syncGoogleHistoryDelta(conn, prevHist);
              if (delta.latestHistoryId) {
                await updateAccountHistoryIdInDb(dbAcc.accountId, delta.latestHistoryId);
              }
            } catch {}
          }
          await cancelSnoozeAndFollowUpOnClientReplyInDb(
            dbAcc.accountId,
            conn.emailAddress,
            messages
          );
          messages = await applyThreadStatesToMessages(dbAcc.accountId, messages);
          if (folderParam === "snoozed") {
            messages = messages.filter((m) => Boolean(m.snoozedUntil));
          } else if (folderParam === "awaiting_reply") {
            const awaitingSet = await listAwaitingReplyThreadIdsInDb(dbAcc.accountId);
            messages = messages.filter((m) =>
              awaitingSet.has(m.threadId || m.id) || Boolean(m.followUpIfNoReplyAt)
            );
          } else if (folderParam === "inbox") {
            messages = messages.filter((m) => !m.snoozedUntil && m.folder !== "spam");
          }
          messages.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
        }

        // Persistir no cache em disco (.email_cache/<email>_<folder>.json)
        if (pageToken) {
          const prevCache = getCachedEmailMessages(conn.emailAddress, folderParam);
          const prevList = prevCache?.messages || [];
          const seen = new Set(prevList.map((m) => m.id));
          const merged = [
            ...prevList,
            ...messages.filter((m) => !seen.has(m.id)),
          ];
          saveCachedEmailMessages(conn.emailAddress, folderParam, merged, nextPageToken);
        } else {
          saveCachedEmailMessages(conn.emailAddress, folderParam, messages, nextPageToken);
        }
      } catch (apiErr: any) {
        if (isGmailAuthError(apiErr)) {
          return NextResponse.json(
            {
              success: false,
              connected: false,
              needsReconnect: true,
              error: "Sua sessão do Gmail expirou ou foi revogada. Reconecte sua conta.",
            },
            { status: 401 }
          );
        }
        console.warn(
          "Oscilação na API oficial de e-mail, servindo cache real do disco:",
          apiErr?.message
        );
        const cached = getCachedEmailMessages(conn.emailAddress, folderParam);
        messages = cached?.messages || [];
        nextPageToken = cached?.nextPageToken;
        isCachedFallback = true;
      }
    } else {
      const mocks = getInitialMockMessages(conn.emailAddress, conn.provider, folderParam);
      messages = applyOverridesToMessages(conn.emailAddress, folderParam, mocks);
    }

    return NextResponse.json({
      success: true,
      connected: true,
      cached: isCachedFallback,
      error: isCachedFallback ? "offline" : undefined,
      email: conn.emailAddress,
      provider: conn.provider,
      folder: folderParam,
      messages,
      nextPageToken,
      counts,
    });
  } catch (err: any) {
    console.error("Erro ao listar e-mails:", err);
    return NextResponse.json(
      { error: "Falha ao carregar e-mails", details: err?.message },
      { status: 500 }
    );
  }
}
