import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessTeam } from "@/lib/auth/rbac";
import { getMemberInspectionInDb } from "@/lib/equipe/metrics-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { userId: string } }
) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!canAccessTeam(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const inspection = await getMemberInspectionInDb(auth.ctx, params.userId);
  if (!inspection) {
    return NextResponse.json({ error: "Membro não encontrado" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, ...inspection });
}

export async function POST(
  request: Request,
  { params }: { params: { userId: string } }
) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!canAccessTeam(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const newOwnerId = String(body.newOwnerId || "").trim();
  const dealId = body.dealId ? String(body.dealId) : null;
  const leadId = body.leadId ? String(body.leadId) : null;

  if (!newOwnerId || (!dealId && !leadId)) {
    return NextResponse.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const { data: prof } = await auth.ctx.admin
    .from("profiles")
    .select("full_name, email")
    .eq("id", newOwnerId)
    .maybeSingle();
  const newOwnerName = prof?.full_name || prof?.email?.split("@")[0] || "Membro";

  if (dealId) {
    await auth.ctx.admin
      .from("crm_deals")
      .update({ owner_id: newOwnerId, updated_at: new Date().toISOString() })
      .eq("id", dealId)
      .eq("organization_id", auth.ctx.organizationId)
      .eq("owner_id", params.userId);
  }

  if (leadId) {
    await auth.ctx.admin
      .from("leads")
      .update({
        owner_id: newOwnerId,
        owner_name: newOwnerName,
        updated_at: new Date().toISOString(),
      })
      .eq("id", leadId)
      .eq("organization_id", auth.ctx.organizationId)
      .eq("owner_id", params.userId);
  }

  return NextResponse.json({ ok: true });
}
