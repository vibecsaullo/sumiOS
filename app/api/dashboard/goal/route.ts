import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import { saveMonthlyGoalInDb } from "@/lib/dashboard/summary-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const body = await req.json();
    const res = await saveMonthlyGoalInDb(userId, {
      yearMonth: body?.yearMonth,
      targetCents: Number(body?.targetCents || 0),
      ownerId: body?.ownerId || null,
    });
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Erro ao salvar meta mensal." },
      { status: 500 }
    );
  }
}
