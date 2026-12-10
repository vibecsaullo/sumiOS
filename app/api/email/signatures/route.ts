import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import {
  deleteSignatureInDb,
  ensureEmailAccountInDb,
  listSignaturesFromDb,
  upsertSignatureInDb,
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
    if (!acc) return NextResponse.json({ signatures: [] });
    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    const signatures = dbAcc?.accountId ? await listSignaturesFromDb(dbAcc.accountId) : [];
    return NextResponse.json({ signatures });
  } catch (err: any) {
    return NextResponse.json({ signatures: [], error: err?.message }, { status: 500 });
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
    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (!dbAcc?.accountId) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 });

    const body = await req.json();
    const signature = await upsertSignatureInDb(dbAcc.accountId, dbAcc.organizationId, {
      id: body.id,
      name: body.name || "Assinatura Padrão",
      htmlContent: body.htmlContent || "",
      autoInsertNew: Boolean(body.autoInsertNew ?? true),
      autoInsertReply: Boolean(body.autoInsertReply ?? true),
      isDefault: Boolean(body.isDefault ?? true),
    });
    return NextResponse.json({ success: true, signature });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
    await deleteSignatureInDb(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
