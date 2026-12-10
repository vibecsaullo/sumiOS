import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import { ensureEmailAccountInDb, searchEmailsInDb } from "@/lib/email/repository";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ matchedIds: [] });

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q") || "";
    if (q.trim().length < 2) return NextResponse.json({ matchedIds: [] });

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (!dbAcc?.accountId) return NextResponse.json({ matchedIds: [] });

    const matched = await searchEmailsInDb(dbAcc.accountId, q);
    return NextResponse.json({ matchedIds: Array.from(matched) });
  } catch (err: any) {
    return NextResponse.json({ matchedIds: [], error: err?.message }, { status: 500 });
  }
}
