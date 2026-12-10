import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import { bulkProjectsActionInDb } from "@/lib/projects/queries-and-bulk";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const body = await req.json();
    const projectIds = Array.isArray(body?.projectIds) ? body.projectIds : [];
    const action = body?.action;
    if (!action?.type) {
      return NextResponse.json({ ok: false, error: "Ação em massa inválida." }, { status: 400 });
    }
    const res = await bulkProjectsActionInDb(userId, projectIds, action);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
