import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import {
  createMilestoneInDb,
  deleteMilestoneInDb,
  updateMilestoneInDb,
} from "@/lib/projects/tasks-milestones";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const body = await req.json();
    const res = await createMilestoneInDb(userId, id, body);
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
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const body = await req.json();
    if (!body?.milestoneId) {
      return NextResponse.json({ ok: false, error: "milestoneId é obrigatório." }, { status: 400 });
    }
    const res = await updateMilestoneInDb(userId, id, body.milestoneId, body);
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
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const milestoneId = searchParams.get("milestoneId") || "";
    if (!milestoneId) {
      return NextResponse.json({ ok: false, error: "milestoneId é obrigatório." }, { status: 400 });
    }
    const res = await deleteMilestoneInDb(userId, id, milestoneId);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
