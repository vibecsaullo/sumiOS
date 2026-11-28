import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  DEFAULT_USER_ID,
  getInitialMockMessages,
  getCachedEmailMessages,
  saveCachedEmailMessages,
  applyOverridesToMessages,
} from "@/lib/email/store";
import { fetchGoogleInboxMessages } from "@/lib/email/google";
import { fetchMicrosoftInboxMessages } from "@/lib/email/microsoft";
import { EmailFolder, EmailMessage, UserEmailConnection } from "@/lib/email/types";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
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
    });
  } catch (err: any) {
    console.error("Erro ao listar e-mails:", err);
    return NextResponse.json(
      { error: "Falha ao carregar e-mails", details: err?.message },
      { status: 500 }
    );
  }
}
