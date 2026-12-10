import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import {
  createTaskInDb,
  deleteTaskInDb,
  updateTaskInDb,
} from "@/lib/projects/tasks-milestones";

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
    const res = await createTaskInDb(userId, id, body);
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
    if (!body?.taskId) {
      return NextResponse.json({ ok: false, error: "taskId é obrigatório." }, { status: 400 });
    }
    const res = await updateTaskInDb(userId, id, body.taskId, body);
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
    const taskId = searchParams.get("taskId") || "";
    if (!taskId) {
      return NextResponse.json({ ok: false, error: "taskId é obrigatório." }, { status: 400 });
    }
    const res = await deleteTaskInDb(userId, id, taskId);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
