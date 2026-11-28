import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  DEFAULT_USER_ID,
  saveMockMessage,
} from "@/lib/email/store";
import { sendGmailMessage } from "@/lib/email/google";
import { sendMicrosoftGraphEmail } from "@/lib/email/microsoft";
import { SendEmailRequest, EmailMessage, UserEmailConnection } from "@/lib/email/types";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
    const body: SendEmailRequest & { fromAccount?: string } = await req.json();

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

    let messageId = `msg-${Date.now()}`;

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
