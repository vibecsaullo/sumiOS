import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import {
  createProjectDeliverableInDb,
  updateDeliverableReviewInDb,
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
    const body = await req.json();
    const res = await createProjectDeliverableInDb(userId, id, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}

export async function PATCH(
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
    const body = await req.json();
    if (!body?.deliverableId) {
      return NextResponse.json({ ok: false, error: "deliverableId é obrigatório." }, { status: 400 });
    }
    const res = await updateDeliverableReviewInDb(userId, id, body.deliverableId, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
