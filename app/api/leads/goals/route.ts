import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canEditCompanyGoals } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }
  if (!canEditCompanyGoals(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json(
      { success: false, error: "Sem permissão para editar metas da empresa." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const yearMonth = String(body?.yearMonth || "").trim();
    if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
      return NextResponse.json(
        { success: false, error: "Formato inválido para 'yearMonth' (esperado YYYY-MM)." },
        { status: 400 }
      );
    }

    const amountReais = Number(body?.amountReais ?? 0);
    if (!Number.isFinite(amountReais) || amountReais < 0) {
      return NextResponse.json(
        { success: false, error: "Valor de meta inválido." },
        { status: 400 }
      );
    }

    const targetAmountCents = Math.round(amountReais * 100);
    const ownerId = body?.ownerId && body.ownerId !== "all" ? String(body.ownerId) : null;
    const pipelineId = body?.funnel && body.funnel !== "all" ? String(body.funnel) : "";

    // Buscar se já existe meta exatamente para este escopo (sem depender de constraint de coalesce no upsert)
    let existingQuery = auth.ctx.admin
      .from("monthly_goals")
      .select("id")
      .eq("organization_id", auth.ctx.organizationId)
      .eq("year_month", yearMonth)
      .eq("pipeline_id", pipelineId);

    existingQuery = ownerId
      ? existingQuery.eq("owner_id", ownerId)
      : existingQuery.is("owner_id", null);

    const { data: existing } = await existingQuery.maybeSingle();

    if (existing?.id) {
      const { error } = await auth.ctx.admin
        .from("monthly_goals")
        .update({
          target_amount_cents: targetAmountCents,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await auth.ctx.admin.from("monthly_goals").insert({
        organization_id: auth.ctx.organizationId,
        year_month: yearMonth,
        owner_id: ownerId,
        pipeline_id: pipelineId,
        target_amount_cents: targetAmountCents,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    }

    return NextResponse.json({
      success: true,
      yearMonth,
      targetAmountReais: Math.round(targetAmountCents / 100),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao salvar meta mensal." },
      { status: 500 }
    );
  }
}
