import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import {
  applyThreadActionInDb,
  ensureEmailAccountInDb,
  listBlockedSendersFromDb,
} from "@/lib/email/repository";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ blockedSenders: [] });

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    const list = dbAcc?.accountId ? await listBlockedSendersFromDb(dbAcc.accountId) : [];
    return NextResponse.json({ blockedSenders: list });
  } catch (err: any) {
    return NextResponse.json({ blockedSenders: [], error: err?.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const pattern = searchParams.get("pattern");
    if (!pattern) return NextResponse.json({ error: "pattern obrigatório" }, { status: 400 });

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (dbAcc?.accountId) {
      await applyThreadActionInDb(dbAcc.accountId, dbAcc.organizationId, {
        externalThreadIds: [],
        action: "unblockSender",
        payload: { pattern },
      });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
