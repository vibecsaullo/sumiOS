import { NextRequest, NextResponse } from "next/server";
import {
  getConnectedAccounts,
  getActiveAccount,
  disconnectAccount,
  DEFAULT_USER_ID,
} from "@/lib/email/store";
import { ConnectedAccountSummary } from "@/lib/email/types";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
    const accounts = await getConnectedAccounts(userId);
    const active = await getActiveAccount(userId);

    if (accounts.length === 0 || !active) {
      return NextResponse.json({
        connected: false,
        accounts: [],
      });
    }

    const summaries: ConnectedAccountSummary[] = accounts.map((a) => ({
      id: a.id,
      email: a.email,
      provider: a.provider,
      name: a.name,
      avatar: a.avatar,
      active: a.active,
    }));

    return NextResponse.json({
      connected: true,
      email: active.email,
      provider: active.provider,
      name: active.name,
      avatar: active.avatar,
      isMock: active.tokens.accessToken.startsWith("mock_"),
      accounts: summaries,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao obter status da conexão", details: err?.message },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
    const { searchParams } = new URL(req.url);
    const targetEmail = searchParams.get("email") || searchParams.get("id");

    if (targetEmail) {
      // Disconnect specific account
      const removed = await disconnectAccount(targetEmail, userId);
      const remainingAccounts = await getConnectedAccounts(userId);
      const newActive = await getActiveAccount(userId);

      return NextResponse.json({
        success: removed,
        message: removed
          ? `Conta ${targetEmail} desconectada com sucesso`
          : "Conta não encontrada",
        remainingCount: remainingAccounts.length,
        connected: remainingAccounts.length > 0,
        activeEmail: newActive?.email || null,
      });
    }

    // Default: Disconnect active account
    const active = await getActiveAccount(userId);
    if (!active) {
      return NextResponse.json({
        success: false,
        message: "Nenhuma conta conectada",
      });
    }

    const removed = await disconnectAccount(active.id, userId);
    const remainingAccounts = await getConnectedAccounts(userId);
    const newActive = await getActiveAccount(userId);

    return NextResponse.json({
      success: removed,
      message: "Conta desconectada com sucesso",
      remainingCount: remainingAccounts.length,
      connected: remainingAccounts.length > 0,
      activeEmail: newActive?.email || null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Erro ao desconectar e-mail", details: err?.message },
      { status: 500 }
    );
  }
}
