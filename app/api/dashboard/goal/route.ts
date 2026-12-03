import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canEditCompanyGoals } from "@/lib/auth/rbac";
import { saveMonthlyGoalInDb } from "@/lib/dashboard/summary-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  if (!canEditCompanyGoals(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para editar metas financeiras." },
      { status: 403 }
    );
  }
  try {
    const body = await req.json();
    const res = await saveMonthlyGoalInDb(auth.ctx.userId, {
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
