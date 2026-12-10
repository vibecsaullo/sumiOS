import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { handoffDealToProjectInDb } from "@/lib/projects/repository";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (
      auth.ctx.role !== "owner" &&
      !auth.ctx.allowedModules.projects &&
      !auth.ctx.allowedModules.funnel
    ) {
      return NextResponse.json(
        { success: false, error: "Sem permissão para enviar leads para Projetos" },
        { status: 403 }
      );
    }
    const userId = auth.ctx.userId;
    const body = await req.json();
    const res = await handoffDealToProjectInDb(userId, body);
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error: res.error,
          existingProject: res.existingProject,
          client: res.client || null,
        },
        { status: res.status }
      );
    }
    return NextResponse.json(
      {
        success: true,
        project: res.project,
        client: res.client || null,
      },
      { status: res.status }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro no handoff do negócio para projeto." },
      { status: 500 }
    );
  }
}
