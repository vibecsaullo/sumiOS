import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { getDashboardSummaryInDb } from "@/lib/dashboard/summary-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    }
    if (auth.ctx.role !== "owner" && !auth.ctx.allowedModules.dashboard) {
      return NextResponse.json({ ok: false, error: "Sem permissão para acessar o Dashboard" }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const effectiveOwnerId =
      auth.ctx.dataScope === "own"
        ? auth.ctx.userId
        : searchParams.get("ownerId") || "all";
    const res = await getDashboardSummaryInDb(auth.ctx.userId, {
      period: (searchParams.get("period") as any) || "all",
      month: searchParams.get("month") || undefined,
      financeMode: searchParams.get("financeMode") === "6m" ? "6m" : "month",
      ownerId: effectiveOwnerId,
      customStart: searchParams.get("customStart") || undefined,
      customEnd: searchParams.get("customEnd") || undefined,
    });
    if (res.ok && auth.ctx.role !== "owner" && !auth.ctx.allowedModules.finance && "finance" in res && res.finance) {
      res.finance = {
        ...res.finance,
        closedRevenueCents: 0,
        prevClosedRevenueCents: 0,
        closedDelta: { pct: null, label: "—", isNew: false },
        monthlyGoalCents: 0,
        openPipelineCents: 0,
        weightedForecastCents: 0,
        receivablesThisMonthCents: 0,
        receivablesCount: 0,
        receivablesOverdueCount: 0,
        openDealsTop: [],
        recentClosings: [],
        series: [],
      };
    }
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Erro ao carregar resumo do Dashboard." },
      { status: 500 }
    );
  }
}
