import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessTeam } from "@/lib/auth/rbac";
import { getTeamOverviewInDb, type TeamPeriod } from "@/lib/equipe/metrics-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!canAccessTeam(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json(
      { error: "Sem permissão para acessar o módulo Equipe" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const period = (searchParams.get("period") || "month") as TeamPeriod;
  const customStart = searchParams.get("start") || undefined;
  const customEnd = searchParams.get("end") || undefined;

  const data = await getTeamOverviewInDb(auth.ctx, { period, customStart, customEnd });
  return NextResponse.json({ ok: true, ...data });
}
