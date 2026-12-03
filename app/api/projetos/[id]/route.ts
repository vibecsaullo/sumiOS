import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import {
  getProjectDetailInDb,
  softDeleteProjectInDb,
  updateProjectInDb,
} from "@/lib/projects/repository";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const res = await getProjectDetailInDb(userId, id);
    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status });
    }
    return NextResponse.json(res);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao carregar projeto." },
      { status: 500 }
    );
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
    const res = await updateProjectInDb(userId, id, body);
    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status });
    }
    return NextResponse.json({ success: true, project: res.project });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao atualizar projeto." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const res = await softDeleteProjectInDb(userId, id);
    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: res.status });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao excluir projeto." },
      { status: 500 }
    );
  }
}
