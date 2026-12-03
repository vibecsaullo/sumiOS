import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import {
  createProjectTemplateInDb,
  deleteProjectTemplateInDb,
  listProjectTemplatesInDb,
} from "@/lib/projects/templates";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const res = await listProjectTemplatesInDb(userId);
    return NextResponse.json(res);
  } catch (err: any) {
    return NextResponse.json({ templates: [], error: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const body = await req.json();
    const res = await createProjectTemplateInDb(userId, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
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
