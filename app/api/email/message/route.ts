import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  getCachedEmailBody,
  saveCachedEmailBody,
} from "@/lib/email/store";
import { fetchGoogleSingleMessage } from "@/lib/email/google";
import { UserEmailConnection } from "@/lib/email/types";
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
    const messageId = searchParams.get("id");
    const requestedEmail = searchParams.get("email");

    if (!messageId) {
      return NextResponse.json({ error: "id é obrigatório" }, { status: 400 });
    }

    const allAccounts = await getConnectedAccounts(userId);
    let targetAccount = await getActiveAccount(userId);

    if (requestedEmail) {
      const match = allAccounts.find(
        (a) => a.email.toLowerCase() === requestedEmail.toLowerCase()
      );
      if (match) targetAccount = match;
    }

    if (!targetAccount) {
      return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });
    }

    // 1. Verificar cache em disco primeiro (retorno instantâneo < 5ms)
    const cached = getCachedEmailBody(targetAccount.email, messageId);
    if (cached && cached.body) {
      return NextResponse.json({
        success: true,
        id: messageId,
        body: cached.body,
        bodyHtml: cached.bodyHtml,
        attachments: cached.attachments,
        bodyLoaded: true,
        cached: true,
      });
    }

    if (
      targetAccount.provider === "google" &&
      !targetAccount.tokens.accessToken.startsWith("mock_")
    ) {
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

      const full = await fetchGoogleSingleMessage(conn, messageId);
      saveCachedEmailBody(targetAccount.email, messageId, {
        body: full.body,
        bodyHtml: full.bodyHtml,
        attachments: full.attachments,
      });

      return NextResponse.json({
        success: true,
        id: messageId,
        ...full,
      });
    }

    return NextResponse.json({
      success: true,
      id: messageId,
      bodyLoaded: true,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Erro ao carregar corpo do e-mail" },
      { status: 500 }
    );
  }
}
