import { NextRequest, NextResponse } from "next/server";
import {
  getActiveAccount,
  getConnectedAccounts,
  applyLocalEmailActionToCache,
} from "@/lib/email/store";
import {
  batchModifyGoogleMessages,
  isGmailAuthError,
  modifyGoogleMessageAction,
} from "@/lib/email/google";
import {
  applyThreadActionInDb,
  ensureEmailAccountInDb,
} from "@/lib/email/repository";
import { EmailActionType, UserEmailConnection } from "@/lib/email/types";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const {
      emailAccount,
      messageId,
      messageIds,
      threadId,
      threadIds,
      action,
      payload,
    } = await req.json();

    const targetMessageIds: string[] = Array.isArray(messageIds)
      ? messageIds.filter(Boolean).map(String)
      : messageId
      ? [String(messageId)]
      : [];

    const targetThreadIds: string[] = Array.isArray(threadIds)
      ? threadIds.filter(Boolean).map(String)
      : threadId
      ? [String(threadId)]
      : targetMessageIds;

    if (targetMessageIds.length === 0 || !action) {
      return NextResponse.json(
        { error: "messageId(s) e action são obrigatórios" },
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

    // 1. Atualizar cache em disco imediatamente
    for (const mid of targetMessageIds) {
      applyLocalEmailActionToCache(
        targetAccount.email,
        mid,
        action as EmailActionType,
        payload?.starred
      );
    }

    // 2. Persistir estado relacional no Postgres (pin, snooze, labels, block, restore, etc.)
    const dbAcc = await ensureEmailAccountInDb(userId, targetAccount);
    if (dbAcc?.accountId) {
      await applyThreadActionInDb(dbAcc.accountId, dbAcc.organizationId, {
        externalThreadIds: targetThreadIds,
        externalMessageIds: targetMessageIds,
        action: action as EmailActionType,
        payload,
      });
    }

    // 3. Sincronizar com a API oficial do Gmail (single ou batchModify)
    let syncedWithProvider = false;
    const localOnlyActions: EmailActionType[] = ["pin", "unpin", "unblockSender"];
    if (
      !localOnlyActions.includes(action as EmailActionType) &&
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
        if (targetMessageIds.length > 1) {
          await batchModifyGoogleMessages(
            conn,
            targetMessageIds,
            action as EmailActionType,
            payload
          );
        } else {
          await modifyGoogleMessageAction(
            conn,
            targetMessageIds[0],
            action as EmailActionType,
            payload
          );
        }
        syncedWithProvider = true;
      } catch (apiErr: any) {
        if (isGmailAuthError(apiErr)) {
          return NextResponse.json(
            {
              success: false,
              needsReconnect: true,
              error: "Sua sessão do Gmail expirou ou foi revogada. Reconecte sua conta.",
            },
            { status: 401 }
          );
        }
        console.warn(
          `Ação '${action}' salva no banco/cache local (API retornou: ${apiErr?.message})`
        );
      }
    }

    return NextResponse.json({
      success: true,
      syncedWithProvider,
      affectedCount: targetMessageIds.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao executar ação no e-mail" },
      { status: 500 }
    );
  }
}
