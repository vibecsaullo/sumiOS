import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { createProjectInDb } from "@/lib/projects/repository";
import { queryProjectsServerSideInDb } from "@/lib/projects/queries-and-bulk";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (!auth.ctx.allowedModules.projects) {
      return NextResponse.json({ error: "Sem permissão para acessar Projetos" }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const tagsParam = searchParams.get("tags") || "";

    const effectiveOwnerId =
      auth.ctx.dataScope === "own" ? auth.ctx.userId : searchParams.get("ownerId") || "todos";

    const result = await queryProjectsServerSideInDb(auth.ctx.userId, {
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 50),
      q: searchParams.get("q") || "",
      status: searchParams.get("status") || "todos",
      stageId: searchParams.get("stageId") || "todos",
      health: searchParams.get("health") || "todos",
      ownerId: effectiveOwnerId,
      clientId: searchParams.get("clientId") || undefined,
      priority: searchParams.get("priority") || "todos",
      tags: tagsParam ? tagsParam.split(",").map((s) => s.trim()).filter(Boolean) : [],
      periodFrom: searchParams.get("periodFrom") || undefined,
      periodTo: searchParams.get("periodTo") || undefined,
      includeArchived: searchParams.get("includeArchived") === "1",
      trash: searchParams.get("trash") === "1",
      sortBy: (searchParams.get("sortBy") as any) || "created_at",
      sortDir: searchParams.get("sortDir") === "asc" ? "asc" : "desc",
      allMatchingIdsOnly: searchParams.get("allIds") === "1",
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { projects: [], totalActive: 0, filteredTotal: 0, error: err?.message || "Erro ao listar projetos." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!auth.ctx.allowedModules.projects) {
      return NextResponse.json({ success: false, error: "Sem permissão para acessar Projetos" }, { status: 403 });
    }
    const body = await req.json();
    const res = await createProjectInDb(auth.ctx.userId, body);
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error: res.error,
          existingProject: res.existingProject,
        },
        { status: res.status }
      );
    }
    return NextResponse.json({ success: true, project: res.project }, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao criar projeto." },
      { status: 500 }
    );
  }
}
