import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import type { Column, Lead } from "@/components/leads/types";

export const dynamic = "force-dynamic";

async function resolveColumnUuid(
  ctx: { admin: any; organizationId: string },
  colKey: string,
  fallbackTitle?: string
): Promise<string | null> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    colKey
  );
  if (isUuid) {
    const { data } = await ctx.admin
      .from("lead_columns")
      .select("id")
      .eq("id", colKey)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();
    if (data?.id) return data.id;
  }

  const { data: byExt } = await ctx.admin
    .from("lead_columns")
    .select("id")
    .eq("external_id", colKey)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();
  if (byExt?.id) return byExt.id;

  const { data: created } = await ctx.admin
    .from("lead_columns")
    .insert({
      organization_id: ctx.organizationId,
      external_id: colKey,
      title: fallbackTitle || colKey,
      subtitle: "Etapa do funil",
      dot_color: "#6c63ff",
      sort_order: 0,
    })
    .select("id")
    .single();

  return created?.id || null;
}

export async function GET() {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const [colsRes, leadsRes] = await Promise.all([
    ctx.admin
      .from("lead_columns")
      .select("id, external_id, title, subtitle, dot_color, sort_order")
      .eq("organization_id", ctx.organizationId)
      .order("sort_order", { ascending: true }),
    ctx.admin
      .from("leads")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);

  if (colsRes.error && leadsRes.error) {
    return NextResponse.json(
      { ok: false, error: leadsRes.error.message },
      { status: 500 }
    );
  }

  const colIdToExt = new Map<string, string>();
  const columns: Column[] = (colsRes.data || []).map((c: any, idx: number) => {
    const resolvedId = c.external_id || c.id;
    colIdToExt.set(c.id, resolvedId);
    return {
      id: resolvedId,
      title: c.title,
      subtitle: c.subtitle || "",
      dotColor: c.dot_color || "#6c63ff",
      order: typeof c.sort_order === "number" ? c.sort_order : idx,
    };
  });

  const leads: Lead[] = (leadsRes.data || []).map((r: any) => ({
    id: r.external_id || r.id,
    title: r.title || "",
    clientName: r.client_name || "",
    value: Number(r.value || 0),
    columnId: colIdToExt.get(r.column_id) || r.column_id,
    source: r.source || "WhatsApp",
    updatedAt:
      r.updated_label ||
      (r.updated_at
        ? new Date(r.updated_at).toLocaleDateString("pt-BR", {
            day: "2-digit",
            month: "short",
          })
        : ""),
    notes: r.notes || "",
    whatsappChatId: r.whatsapp_chat_jid || undefined,
    phone: r.phone || undefined,
    email: r.email || undefined,
    phoneDdi: r.phone_ddi || undefined,
    roleTitle: r.role_title || undefined,
    linkedinUrl: r.linkedin_url || undefined,
    companyId: r.company_id || undefined,
    companyName: r.company_name || undefined,
    attributionChannel: r.attribution_channel || r.source || undefined,
    utmSource: r.utm_source || undefined,
    utmMedium: r.utm_medium || undefined,
    utmCampaign: r.utm_campaign || undefined,
    entryForm: r.entry_form || undefined,
    createdAt: r.created_at || undefined,
    timezone: r.timezone || undefined,
    leadStatus: r.lead_status || undefined,
    temperature: r.temperature || undefined,
    ownerId: r.owner_id || undefined,
    ownerName: r.owner_name || undefined,
    leadScore: typeof r.lead_score === "number" ? r.lead_score : undefined,
    nextStep: r.next_step || undefined,
    nextStepAt: r.next_step_at || undefined,
    funnelName: r.funnel_name || undefined,
    lossReason: r.loss_reason || undefined,
    lossNotes: r.loss_notes || undefined,
    wonAt: r.won_at || undefined,
    lostAt: r.lost_at || undefined,
  }));

  return NextResponse.json({
    ok: true,
    organizationId: ctx.organizationId,
    columns,
    leads,
  });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  const body = await request.json().catch(() => ({}));
  const lead = body?.lead as (Partial<Lead> & { ownerId?: string }) | undefined;
  if (!lead || !lead.title) {
    return NextResponse.json({ ok: false, error: "Dados do lead inválidos" }, { status: 400 });
  }

  const colUuid = await resolveColumnUuid(
    ctx,
    String(lead.columnId || "chegou"),
    String(body?.columnTitle || lead.columnId || "Chegou")
  );
  if (!colUuid) {
    return NextResponse.json({ ok: false, error: "Etapa do funil inválida" }, { status: 400 });
  }

  const leadKey = String(lead.id || `lead-${Date.now()}`);
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    leadKey
  );
  const valueNum = Number(lead.value || 0);

  const payload: Record<string, any> = {
    organization_id: ctx.organizationId,
    column_id: colUuid,
    owner_id: lead.ownerId || ctx.userId,
    created_by: ctx.userId,
    title: String(lead.title).trim(),
    client_name: String(lead.clientName || "").trim(),
    value: valueNum,
    amount_cents: Math.round(valueNum * 100),
    source: String(lead.source || "WhatsApp"),
    phone: String(lead.phone || ""),
    notes: String(lead.notes || ""),
    updated_label: String(lead.updatedAt || "Agora"),
    email: lead.email || null,
    owner_name: lead.ownerName || null,
    updated_at: new Date().toISOString(),
  };

  if (isUuid) {
    const { data: existingById } = await ctx.admin
      .from("leads")
      .select("id")
      .eq("id", leadKey)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    if (existingById?.id) {
      const { data, error } = await ctx.admin
        .from("leads")
        .update(payload)
        .eq("id", existingById.id)
        .eq("organization_id", ctx.organizationId)
        .select("*")
        .single();
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, lead: data });
    }
  } else {
    payload.external_id = leadKey;
  }

  const { data, error } = await ctx.admin
    .from("leads")
    .upsert(payload, { onConflict: "organization_id,external_id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, lead: data });
}

export async function PATCH(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  const body = await request.json().catch(() => ({}));
  const leadId = String(body.leadId || "").trim();
  const targetColumnId = String(body.columnId || "").trim();
  if (!leadId || !targetColumnId) {
    return NextResponse.json({ ok: false, error: "Parâmetros inválidos" }, { status: 400 });
  }

  const colUuid = await resolveColumnUuid(ctx, targetColumnId, body.columnTitle);
  if (!colUuid) {
    return NextResponse.json({ ok: false, error: "Etapa não encontrada" }, { status: 404 });
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    leadId
  );
  let q = ctx.admin
    .from("leads")
    .update({
      column_id: colUuid,
      updated_label: "Agora",
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", ctx.organizationId);

  q = isUuid ? q.eq("id", leadId) : q.eq("external_id", leadId);
  const { error } = await q;
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
