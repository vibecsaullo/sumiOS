import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import { getDashboardSummaryInDb } from "@/lib/dashboard/summary-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { searchParams } = new URL(req.url);
    const res = await getDashboardSummaryInDb(userId, {
      period: (searchParams.get("period") as any) || "all",
      month: searchParams.get("month") || undefined,
      financeMode: searchParams.get("financeMode") === "6m" ? "6m" : "month",
      ownerId: searchParams.get("ownerId") || "all",
      customStart: searchParams.get("customStart") || undefined,
      customEnd: searchParams.get("customEnd") || undefined,
    });
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Erro ao carregar resumo do Dashboard." },
      { status: 500 }
    );
  }
}
