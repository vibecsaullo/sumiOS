import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import {
  ensureEmailAccountInDb,
  listEmailInternalNotesInDb,
  saveEmailInternalNoteInDb,
} from "@/lib/email/repository";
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
    if (!acc) return NextResponse.json({ notes: [] });

    const { searchParams } = new URL(req.url);
    const threadId = searchParams.get("threadId");
    if (!threadId) return NextResponse.json({ notes: [] });

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    const notes = dbAcc?.accountId
      ? await listEmailInternalNotesInDb(dbAcc.accountId, threadId)
      : [];
    return NextResponse.json({ notes });
  } catch (err: any) {
    return NextResponse.json({ notes: [], error: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });

    const { threadId, text } = await req.json();
    if (!threadId || !String(text || "").trim()) {
      return NextResponse.json({ error: "threadId e text são obrigatórios" }, { status: 400 });
    }

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (!dbAcc?.accountId) {
      return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 });
    }

    const note = await saveEmailInternalNoteInDb(dbAcc.accountId, dbAcc.organizationId, {
      externalThreadId: String(threadId),
      authorEmail: acc.email,
      text: String(text).trim(),
    });

    return NextResponse.json({ success: true, note });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
