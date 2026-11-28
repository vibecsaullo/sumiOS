import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  DEFAULT_USER_ID,
  applyLocalEmailActionToCache,
} from "@/lib/email/store";
import { modifyGoogleMessageAction } from "@/lib/email/google";
import { EmailActionType, UserEmailConnection } from "@/lib/email/types";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
    const { emailAccount, messageId, action, payload } = await req.json();
    if (!messageId || !action) {
      return NextResponse.json(
        { error: "messageId e action são obrigatórios" },
        { status: 400 }
      );
    }

    const allAccounts = await getConnectedAccounts(userId);
    let targetAccount = await getActiveAccount(userId);

    if (emailAccount) {
      const match = allAccounts.find(
        (a) => a.email.toLowerCase() === String(emailAccount).toLowerCase()
      );
      if (match) targetAccount = match;
    }

    if (!targetAccount) {
      return NextResponse.json(
        { error: "Nenhuma conta de e-mail conectada" },
        { status: 401 }
      );
    }

    // 1. Atualizar cache em disco e overrides imediatamente para persistência instantânea
    applyLocalEmailActionToCache(
      targetAccount.email,
      String(messageId),
      action as EmailActionType,
      payload?.starred
    );

    // 2. Executar na API oficial do Gmail (se conta real Google)
    let syncedWithProvider = false;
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
      try {
        await modifyGoogleMessageAction(
          conn,
          String(messageId),
          action as EmailActionType,
          payload
        );
        syncedWithProvider = true;
      } catch (apiErr: any) {
        console.warn(
          `Ação '${action}' salva no cache local (API retornou: ${apiErr?.message})`
        );
      }
    }

    return NextResponse.json({
      success: true,
      syncedWithProvider,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao executar ação no e-mail" },
      { status: 500 }
    );
  }
}
