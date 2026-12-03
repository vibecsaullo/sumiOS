import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount, DEFAULT_USER_ID } from "@/lib/email/store";
import { ensureEmailAccountInDb, updateThreadCrmInDb } from "@/lib/email/repository";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || DEFAULT_USER_ID;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });

    const {
      threadId,
      threadIds,
      leadId,
      contactId,
      ownerId,
      ownerName,
      followUpIfNoReplyAt,
    } = await req.json();

    const targets: string[] = Array.isArray(threadIds)
      ? threadIds.filter(Boolean).map(String)
      : threadId
      ? [String(threadId)]
      : [];

    if (targets.length === 0) {
      return NextResponse.json({ error: "threadId(s) obrigatório" }, { status: 400 });
    }

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (dbAcc?.accountId) {
      await Promise.allSettled(
        targets.map((tid) =>
          updateThreadCrmInDb(dbAcc.accountId, dbAcc.organizationId, {
            externalThreadId: tid,
            leadId,
            contactId,
            ownerId,
            ownerName,
            followUpIfNoReplyAt,
          })
        )
      );
    }

    return NextResponse.json({ success: true, affectedCount: targets.length });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
