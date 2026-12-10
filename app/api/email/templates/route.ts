import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import {
  deleteTemplateInDb,
  ensureEmailAccountInDb,
  listTemplatesFromDb,
  upsertTemplateInDb,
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
    const dbAcc = acc ? await ensureEmailAccountInDb(userId, acc) : null;
    const templates = await listTemplatesFromDb(dbAcc?.organizationId || null, userId);
    return NextResponse.json({ templates });
  } catch (err: any) {
    return NextResponse.json({ templates: [], error: err?.message }, { status: 500 });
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
    const dbAcc = acc ? await ensureEmailAccountInDb(userId, acc) : null;
    const body = await req.json();
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Título é obrigatório" }, { status: 400 });
    }
    const template = await upsertTemplateInDb(dbAcc?.organizationId || null, userId, body);
    return NextResponse.json({ success: true, template });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
    await deleteTemplateInDb(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
