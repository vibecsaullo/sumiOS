import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount, DEFAULT_USER_ID } from "@/lib/email/store";
import { ensureEmailAccountInDb, searchEmailsInDb } from "@/lib/email/repository";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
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
