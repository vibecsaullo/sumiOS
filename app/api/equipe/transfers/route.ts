import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessTeam } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  const isTeamManager = canAccessTeam(ctx.role, ctx.allowedModules);

  let query = ctx.admin
    .from("lead_transfer_requests")
    .select("id, organization_id, client_id, from_owner_id, to_owner_id, requested_by, reason, status, reviewed_by, reviewed_at, created_at")
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (!isTeamManager) {
    query = query.or(`requested_by.eq.${ctx.userId},from_owner_id.eq.${ctx.userId}`);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ requests: [], schemaPending: true });
  }
  return NextResponse.json({ requests: data || [] });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  const body = await request.json().catch(() => ({}));

  const clientId = body.clientId ? String(body.clientId) : null;
  const leadId = body.leadId ? String(body.leadId) : null;
  const fromOwnerId = body.fromOwnerId ? String(body.fromOwnerId) : null;
  const reason = String(body.reason || "").trim();

  if (!clientId && !leadId) {
    return NextResponse.json({ error: "Informe clientId ou leadId" }, { status: 400 });
  }

  const { data, error } = await ctx.admin
    .from("lead_transfer_requests")
    .insert({
      organization_id: ctx.organizationId,
      client_id: clientId,
      lead_id: leadId,
      from_owner_id: fromOwnerId,
      requested_by: ctx.userId,
      reason,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, request: data });
}

export async function PATCH(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canAccessTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json(
      { error: "Apenas gestores com acesso à aba Equipe podem aprovar transferências" },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const requestId = String(body.requestId || "").trim();
  const decision = body.decision === "approved" ? "approved" : body.decision === "rejected" ? "rejected" : null;

  if (!requestId || !decision) {
    return NextResponse.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const { data: reqRow } = await ctx.admin
    .from("lead_transfer_requests")
    .select("*")
    .eq("id", requestId)
    .eq("organization_id", ctx.organizationId)
    .eq("status", "pending")
    .maybeSingle();

  if (!reqRow) {
    return NextResponse.json({ error: "Solicitação pendente não encontrada" }, { status: 404 });
  }

  if (decision === "approved") {
    const { data: requesterProf } = await ctx.admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", reqRow.requested_by)
      .maybeSingle();
    const newOwnerName =
      requesterProf?.full_name || requesterProf?.email?.split("@")[0] || "Membro";

    if (reqRow.client_id) {
      await ctx.admin
        .from("clients")
        .update({
          owner_id: reqRow.requested_by,
          owner_name: newOwnerName,
          updated_at: new Date().toISOString(),
        })
        .eq("id", reqRow.client_id)
        .eq("organization_id", ctx.organizationId);
    }
    if (reqRow.lead_id) {
      await ctx.admin
        .from("leads")
        .update({
          owner_id: reqRow.requested_by,
          owner_name: newOwnerName,
          updated_at: new Date().toISOString(),
        })
        .eq("id", reqRow.lead_id)
        .eq("organization_id", ctx.organizationId);
    }
  }

  const { error } = await ctx.admin
    .from("lead_transfer_requests")
    .update({
      status: decision,
      reviewed_by: ctx.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", requestId)
    .eq("organization_id", ctx.organizationId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, status: decision });
}
