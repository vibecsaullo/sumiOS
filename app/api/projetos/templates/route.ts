import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import {
  createProjectTemplateInDb,
  deleteProjectTemplateInDb,
  listProjectTemplatesInDb,
} from "@/lib/projects/templates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ templates: [], error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const res = await listProjectTemplatesInDb(userId);
    return NextResponse.json(res);
  } catch (err: any) {
    return NextResponse.json({ templates: [], error: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const body = await req.json();
    const res = await createProjectTemplateInDb(userId, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const { searchParams } = new URL(req.url);
    const templateId = searchParams.get("id") || "";
    if (!templateId) {
      return NextResponse.json({ ok: false, error: "id é obrigatório." }, { status: 400 });
    }
    const res = await deleteProjectTemplateInDb(userId, templateId);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
