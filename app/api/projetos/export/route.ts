import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import { exportProjectsCsvInDb } from "@/lib/projects/queries-and-bulk";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { searchParams } = new URL(req.url);
    const idsParam = searchParams.get("ids") || "";
    const tagsParam = searchParams.get("tags") || "";

    const csv = await exportProjectsCsvInDb(userId, {
      q: searchParams.get("q") || "",
      status: searchParams.get("status") || "todos",
      stageId: searchParams.get("stageId") || "todos",
      health: searchParams.get("health") || "todos",
      ownerId: searchParams.get("ownerId") || "todos",
      priority: searchParams.get("priority") || "todos",
      tags: tagsParam ? tagsParam.split(",").filter(Boolean) : [],
      includeArchived: searchParams.get("includeArchived") === "1",
      selectedIds: idsParam ? idsParam.split(",").filter(Boolean) : undefined,
    });

    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="projetos-crm-${today}.csv"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
