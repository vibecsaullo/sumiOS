import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessReports } from "@/lib/auth/rbac";
import { generateServerCrmReport } from "@/lib/leads/reports-service";
import type { ReportPeriodMode } from "@/lib/leads/report-period";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }
  if (!canAccessReports(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json(
      { success: false, error: "Sem permissão para acessar relatórios." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const now = new Date();
    const mode: ReportPeriodMode =
      searchParams.get("mode") === "last30" ? "last30" : "month";
    const year = Number(searchParams.get("year") ?? now.getFullYear());
    const month = Number(searchParams.get("month") ?? now.getMonth());
    const ownerId =
      auth.ctx.dataScope === "own"
        ? auth.ctx.userId
        : searchParams.get("ownerId") || "all";
    const funnel = searchParams.get("funnel") || "all";
    const channel = searchParams.get("channel") || "all";

    const result = await generateServerCrmReport(auth.ctx, {
      mode,
      year,
      month,
      ownerId,
      funnel,
      channel,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({ success: true, report: result.report });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao gerar relatório CRM." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireOrgContext(["owner", "admin"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    const now = new Date();
    const mode: ReportPeriodMode = body?.mode === "last30" ? "last30" : "month";
    const year = Number(body?.year ?? now.getFullYear());
    const month = Number(body?.month ?? now.getMonth());
    const ownerId =
      auth.ctx.dataScope === "own"
        ? auth.ctx.userId
        : String(body?.ownerId || "all");
    const funnel = String(body?.funnel || "all");
    const channel = String(body?.channel || "all");

    const result = await generateServerCrmReport(auth.ctx, {
      mode,
      year,
      month,
      ownerId,
      funnel,
      channel,
      forceRecalculate: true,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({ success: true, report: result.report });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao recalcular snapshot." },
      { status: 500 }
    );
  }
}
