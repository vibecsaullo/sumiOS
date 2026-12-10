import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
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
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const { id } = await context.params;
    const res = await getProjectDetailInDb(auth.ctx.userId, id);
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
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const { id } = await context.params;
    const body = await req.json();
    const res = await updateProjectInDb(auth.ctx.userId, id, body);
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
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireModuleOrgContext("projects");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const { id } = await context.params;
    const permanent = new URL(req.url).searchParams.get("permanent") === "1";
    const res = await softDeleteProjectInDb(auth.ctx.userId, id, {
      organizationId: auth.ctx.organizationId,
      permanent,
    });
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
