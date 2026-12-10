import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  saveMockMessage,
} from "@/lib/email/store";
import { sendGmailMessage } from "@/lib/email/google";
import { sendMicrosoftGraphEmail } from "@/lib/email/microsoft";
import { SendEmailRequest, EmailMessage, UserEmailConnection } from "@/lib/email/types";
import {
  deleteDraftOrScheduledInDb,
  ensureEmailAccountInDb,
  saveEmailInternalNoteInDb,
  saveScheduledOrDraftEmailInDb,
  updateThreadCrmInDb,
} from "@/lib/email/repository";
import { deleteGmailDraft } from "@/lib/email/google";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const body: SendEmailRequest & {
      fromAccount?: string;
      draftId?: string;
      gmailDraftId?: string;
      messageKind?: string;
    } = await req.json();

    // Trava absoluta: notas internas nunca podem sair por e-mail
    if (body.messageKind === "internal_note") {
      const acc = await getActiveAccount(userId);
      const dbAcc = acc ? await ensureEmailAccountInDb(userId, acc) : null;
      if (!dbAcc?.accountId || !body.threadId) {
        return NextResponse.json({ error: "threadId obrigatório para nota interna" }, { status: 400 });
      }
      const note = await saveEmailInternalNoteInDb(dbAcc.accountId, dbAcc.organizationId, {
        externalThreadId: body.threadId,
        authorEmail: acc!.email,
        text: body.body || "",
      });
      return NextResponse.json({ success: true, internalNote: true, note });
    }

    if (!body.to || !body.subject || !body.body) {
      return NextResponse.json(
        { error: "Destinatário, assunto e corpo são obrigatórios." },
        { status: 400 }
      );
    }

    const allAccounts = await getConnectedAccounts(userId);
    let targetAccount = await getActiveAccount(userId);

    if (body.fromAccount) {
      const match = allAccounts.find(
        (a) => a.email.toLowerCase() === body.fromAccount?.toLowerCase()
      );
      if (match) targetAccount = match;
    }

    if (!targetAccount) {
      return NextResponse.json(
        { error: "Nenhuma conta de e-mail conectada", connected: false },
        { status: 401 }
      );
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

    const dbAcc = await ensureEmailAccountInDb(userId, targetAccount);

    // Se for envio agendado (scheduledAt no futuro), salvar como pendente e não disparar agora
    if (body.scheduledAt) {
      const scheduledDate = new Date(body.scheduledAt);
      if (!isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now() + 5000) {
        if (dbAcc?.accountId) {
          const scheduledId = await saveScheduledOrDraftEmailInDb(
            dbAcc.accountId,
            dbAcc.organizationId,
            {
              senderEmail: conn.emailAddress,
              to: body.to,
              cc: body.cc,
              bcc: body.bcc,
              subject: body.subject,
              body: body.body,
              bodyHtml: body.bodyHtml,
              isDraft: false,
              scheduledAt: scheduledDate.toISOString(),
              threadExternalId: body.threadId,
              inReplyTo: body.inReplyTo,
              referencesHeader: body.referencesHeader,
              attachments: body.attachments,
            }
          );
          if (body.draftId) await deleteDraftOrScheduledInDb(body.draftId);
          return NextResponse.json({
            success: true,
            scheduled: true,
            scheduledId,
            scheduledAt: scheduledDate.toISOString(),
          });
        }
      }
    }

    let messageId = `msg-${Date.now()}`;

    if (body.trackingEnabled && !conn.accessToken.startsWith("mock_")) {
      const token = `trk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const htmlBase =
        body.bodyHtml ||
        `<div style="font-family:sans-serif;white-space:pre-wrap;">${body.body.replace(/</g, "&lt;")}</div>`;
      body.bodyHtml = `${htmlBase}<img src="${origin}/api/email/track/open?token=${token}" width="1" height="1" alt="" style="display:none;" />`;
    }

    // If it's a real connection (not mock), send through provider API
    if (!conn.accessToken.startsWith("mock_")) {
      try {
        if (conn.provider === "google") {
          const res = await sendGmailMessage(conn, body);
          messageId = res.messageId;
        } else {
          const res = await sendMicrosoftGraphEmail(conn, body);
          messageId = res.messageId;
        }
      } catch (sendErr: any) {
        console.error("Erro ao enviar pela API oficial:", sendErr);
        return NextResponse.json(
          { error: "Falha ao enviar pelo provedor", details: sendErr?.message },
          { status: 502 }
        );
      }
    }

    if (body.followUpIfNoReplyAt && dbAcc?.accountId) {
      await updateThreadCrmInDb(dbAcc.accountId, dbAcc.organizationId, {
        externalThreadId: body.threadId || messageId,
        followUpIfNoReplyAt: body.followUpIfNoReplyAt,
      });
    }

    // Limpar rascunho se veio de um draft salvo
    if (body.draftId) {
      await deleteDraftOrScheduledInDb(body.draftId).catch(() => {});
    }
    if (body.gmailDraftId && conn.provider === "google" && !conn.accessToken.startsWith("mock_")) {
      await deleteGmailDraft(conn, body.gmailDraftId).catch(() => {});
    }

    // Record sent message locally
    const sentMessage: EmailMessage = {
      id: messageId,
      from: conn.emailAddress,
      to: body.to,
      subject: body.subject,
      snippet: body.body.slice(0, 100),
      body: body.body,
      date: "Agora mesmo",
      isRead: true,
      folder: "sent",
      provider: conn.provider,
      attachments: body.attachments?.map((a, idx) => ({
        id: `att-sent-${idx}-${Date.now()}`,
        filename: a.filename,
        mimeType: a.mimeType,
        size: `${Math.round(a.content.length * 0.75 / 1024)} KB`,
      })),
    };
    saveMockMessage(sentMessage);

    return NextResponse.json({
      success: true,
      messageId,
      message: "E-mail enviado com sucesso!",
    });
  } catch (err: any) {
    console.error("Erro ao enviar e-mail:", err);
    return NextResponse.json(
      { error: "Falha no servidor ao processar envio", details: err?.message },
      { status: 500 }
    );
  }
}
