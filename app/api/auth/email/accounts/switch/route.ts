import { NextRequest, NextResponse } from "next/server";
import {
  setActiveAccount,
  getConnectedAccounts,
} from "@/lib/email/store";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const body = await req.json();
    const target = body.email || body.id;

    if (!target) {
      return NextResponse.json(
        { error: "Informe o email ou id da conta para ativar." },
        { status: 400 }
      );
    }

    const newActive = await setActiveAccount(target, userId);

    if (!newActive) {
      return NextResponse.json(
        { error: "Conta não encontrada na lista de conexões." },
        { status: 404 }
      );
    }

    const accounts = await getConnectedAccounts(userId);

    return NextResponse.json({
      success: true,
      activeAccount: {
        id: newActive.id,
        email: newActive.email,
        provider: newActive.provider,
        name: newActive.name,
        avatar: newActive.avatar,
        active: true,
      },
      accounts: accounts.map((a) => ({
        id: a.id,
        email: a.email,
        provider: a.provider,
        name: a.name,
        avatar: a.avatar,
        active: a.active,
      })),
    });
  } catch (err: any) {
    console.error("Erro ao alternar conta de e-mail:", err);
    return NextResponse.json(
      { error: "Falha ao trocar conta ativa", details: err?.message },
      { status: 500 }
    );
  }
}
