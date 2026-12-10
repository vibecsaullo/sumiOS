import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import {
  deleteProjectAttachmentInDb,
  uploadProjectAttachmentInDb,
} from "@/lib/projects/deliverables-and-finance";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const { id } = await context.params;
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Arquivo não enviado." }, { status: 400 });
    }
    const arrayBuffer = await file.arrayBuffer();
    const res = await uploadProjectAttachmentInDb(userId, id, {
      name: file.name,
      type: file.type,
      size: file.size,
      buffer: Buffer.from(arrayBuffer),
    });
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const attachmentId = searchParams.get("attachmentId") || "";
    if (!attachmentId) {
      return NextResponse.json({ ok: false, error: "attachmentId é obrigatório." }, { status: 400 });
    }
    const res = await deleteProjectAttachmentInDb(userId, id, attachmentId);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
