import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import { instantiateProjectFromTemplateInDb } from "@/lib/projects/templates";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const body = await req.json();
    const res = await instantiateProjectFromTemplateInDb(userId, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
