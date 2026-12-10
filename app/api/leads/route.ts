import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import type { Column, Lead } from "@/components/leads/types";

export const dynamic = "force-dynamic";

function parseLeadMoneyNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const cleaned = trimmed.replace(/[R$\s]/g, "");
    const normalized =
      cleaned.includes(",") && cleaned.includes(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.includes(",")
        ? cleaned.replace(",", ".")
        : cleaned;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function resolveLeadValueAndCents(r: Record<string, any>): { value: number; amountCents: number } {
  const centsCandidates = [r.amount_cents, r.amountCents, r.total_cents, r.totalCents];
  const reaisCandidates = [r.value, r.amount];

  for (const valRaw of reaisCandidates) {
    const n = parseLeadMoneyNumber(valRaw);
    if (n !== null && n > 0) {
      return { value: Number(n.toFixed(2)), amountCents: Math.round(n * 100) };
    }
  }
  for (const centsRaw of centsCandidates) {
    const c = parseLeadMoneyNumber(centsRaw);
    if (c !== null && c > 0) {
      const cents = Math.round(c);
      return { value: Number((cents / 100).toFixed(2)), amountCents: cents };
    }
  }
  return { value: 0, amountCents: 0 };
}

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

async function syncLeadRowToCrmDeals(
  ctx: { organizationId: string; userId: string; admin: any },
  leadRow: any,
  columnTitleHint?: string
): Promise<{ ok: boolean; error?: string }> {
  const { data: colRow } = await ctx.admin
    .from("lead_columns")
    .select("id, title, external_id")
    .eq("id", leadRow.column_id)
    .maybeSingle();

  const stageName = colRow?.title || String(columnTitleHint || leadRow.column_id || "Funil");
  const stageLower = stageName.toLowerCase();
  const isWon = colRow?.external_id === "fechou" || /fech|ganh/i.test(stageLower);
  const isLost = /perd|descart/i.test(stageLower);
  const dealStatus = isWon ? "won" : isLost ? "lost" : "open";
  const amountCents = Math.max(
    0,
    Number(leadRow.amount_cents || 0) || Math.round(Number(leadRow.value || 0) * 100)
  );
  const nowIso = new Date().toISOString();

  const { data: existingDeal } = await ctx.admin
    .from("crm_deals")
    .select("id, status, won_at, lost_at")
    .eq("organization_id", ctx.organizationId)
    .eq("lead_id", leadRow.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (existingDeal?.id) {
    const { error } = await ctx.admin
      .from("crm_deals")
      .update({
        title: leadRow.title || "Negócio",
        amount_cents: amountCents,
        stage_name: stageName,
        status: dealStatus,
        owner_id: leadRow.owner_id || ctx.userId,
        won_at: isWon ? leadRow.won_at || existingDeal.won_at || nowIso : null,
        lost_at: isLost ? leadRow.lost_at || existingDeal.lost_at || nowIso : null,
        loss_reason: isLost ? leadRow.loss_reason || "Perdido no funil" : "",
        updated_at: nowIso,
      })
      .eq("id", existingDeal.id)
      .eq("organization_id", ctx.organizationId)
      .select("id");
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  const { error } = await ctx.admin
    .from("crm_deals")
    .insert({
      organization_id: ctx.organizationId,
      lead_id: leadRow.id,
      owner_id: leadRow.owner_id || ctx.userId,
      title: leadRow.title || "Negócio",
      amount_cents: amountCents,
      stage_name: stageName,
      status: dealStatus,
      won_at: isWon ? leadRow.won_at || nowIso : null,
      lost_at: isLost ? leadRow.lost_at || nowIso : null,
      loss_reason: isLost ? leadRow.loss_reason || "Perdido no funil" : "",
    })
    .select("id");
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function GET() {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (
    ctx.role !== "owner" &&
    !ctx.allowedModules.funnel &&
    !ctx.allowedModules.whatsapp &&
    !ctx.allowedModules.clients
  ) {
    return NextResponse.json({ ok: false, error: "Sem permissão para acessar Leads" }, { status: 403 });
  }

  let leadsQuery = ctx.admin
    .from("leads")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (ctx.dataScope === "own") {
    leadsQuery = leadsQuery.or(
      `owner_id.eq.${ctx.userId},assigned_to.eq.${ctx.userId},and(owner_id.is.null,assigned_to.is.null)`
    );
  }

  const [colsRes, leadsRes] = await Promise.all([
    ctx.admin
      .from("lead_columns")
      .select("id, external_id, title, subtitle, dot_color, sort_order")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    leadsQuery,
  ]);

  if (colsRes.error || leadsRes.error) {
    return NextResponse.json(
      { ok: false, error: (leadsRes.error || colsRes.error)?.message || "Erro ao carregar leads" },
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

  const leads: Lead[] = (leadsRes.data || []).map((r: any) => {
    const { value: resolvedValue } = resolveLeadValueAndCents(r);
    return {
      id: r.external_id || r.id,
      title: r.title || "",
      clientName: r.client_name || "",
      value: resolvedValue,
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
    diagnosticPain: r.diagnostic_pain || undefined,
    diagnosticBudget: r.diagnostic_budget || undefined,
    diagnosticDeadline: r.diagnostic_deadline || undefined,
    discardReason: r.discard_reason || undefined,
    optIn: typeof r.opt_in === "boolean" ? r.opt_in : undefined,
    legalBasis: r.legal_basis || undefined,
    consentAt: r.consent_at || undefined,
    doNotDisturb: typeof r.do_not_disturb === "boolean" ? r.do_not_disturb : undefined,
    tags: Array.isArray(r.tags) ? r.tags : undefined,
    customFields: r.custom_fields && typeof r.custom_fields === "object" ? r.custom_fields : undefined,
    optOut: typeof r.opt_out === "boolean" ? r.opt_out : undefined,
    whatsappOptIn: typeof r.whatsapp_opt_in === "boolean" ? r.whatsapp_opt_in : undefined,
    emailOptIn: typeof r.email_opt_in === "boolean" ? r.email_opt_in : undefined,
    };
  });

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
  const lead = body?.lead as (Partial<Lead> & Record<string, any>) | undefined;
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

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const leadKey = String(lead.id || `lead-${Date.now()}`);
  const isUuid = uuidRegex.test(leadKey);
  const safeOwnerId =
    lead.ownerId && uuidRegex.test(String(lead.ownerId)) ? String(lead.ownerId) : ctx.userId;
  const safeCompanyId =
    lead.companyId && uuidRegex.test(String(lead.companyId)) ? String(lead.companyId) : null;
  const hasMoneyField =
    lead.value !== undefined ||
    lead.amount !== undefined ||
    lead.amount_cents !== undefined ||
    lead.amountCents !== undefined ||
    lead.total_cents !== undefined ||
    lead.totalCents !== undefined;
  const { value: valueNum, amountCents } = resolveLeadValueAndCents(lead);

  const payload: Record<string, any> = {
    organization_id: ctx.organizationId,
    column_id: colUuid,
    owner_id: safeOwnerId,
    created_by: ctx.userId,
    title: String(lead.title).trim(),
    client_name: String(lead.clientName || "").trim(),
    ...(hasMoneyField ? { value: valueNum, amount_cents: amountCents } : {}),
    source: String(lead.source || "WhatsApp"),
    phone: String(lead.phone || ""),
    phone_ddi: lead.phoneDdi || null,
    whatsapp_chat_jid: lead.whatsappChatId || null,
    notes: String(lead.notes || ""),
    updated_label: String(lead.updatedAt || "Agora"),
    email: lead.email || null,
    role_title: lead.roleTitle || null,
    linkedin_url: lead.linkedinUrl || null,
    company_id: safeCompanyId,
    company_name: lead.companyName || null,
    diagnostic_pain: lead.diagnosticPain || null,
    diagnostic_budget: lead.diagnosticBudget || null,
    diagnostic_deadline: lead.diagnosticDeadline || null,
    discard_reason: lead.discardReason || null,
    opt_in: Boolean(lead.optIn),
    legal_basis: lead.legalBasis || null,
    consent_at: lead.consentAt || null,
    do_not_disturb: Boolean(lead.doNotDisturb),
    attribution_channel: String(lead.attributionChannel || lead.source || ""),
    utm_source: String(lead.utmSource || ""),
    utm_medium: lead.utmMedium || null,
    utm_campaign: lead.utmCampaign || null,
    entry_form: lead.entryForm || null,
    timezone: lead.timezone || null,
    lead_status: String(lead.leadStatus || "novo"),
    temperature: lead.temperature || null,
    owner_name: String(lead.ownerName || ""),
    lead_score: typeof lead.leadScore === "number" ? lead.leadScore : null,
    next_step: lead.nextStep || null,
    next_step_at: lead.nextStepAt || null,
    funnel_name: lead.funnelName || null,
    loss_reason: String(lead.lossReason || ""),
    loss_notes: lead.lossNotes || null,
    won_at: lead.wonAt || null,
    lost_at: lead.lostAt || null,
    tags: Array.isArray(lead.tags) ? lead.tags : [],
    custom_fields:
      lead.customFields && typeof lead.customFields === "object" ? lead.customFields : {},
    opt_out: Boolean(lead.optOut),
    whatsapp_opt_in: lead.whatsappOptIn !== false,
    email_opt_in: lead.emailOptIn !== false,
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
      const dealSync = await syncLeadRowToCrmDeals(ctx, data, body.columnTitle);
      if (!dealSync.ok) {
        return NextResponse.json({ ok: false, error: dealSync.error || "Erro ao sincronizar negócio" }, { status: 500 });
      }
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
  const dealSync = await syncLeadRowToCrmDeals(ctx, data, body.columnTitle);
  if (!dealSync.ok) {
    return NextResponse.json({ ok: false, error: dealSync.error || "Erro ao sincronizar negócio" }, { status: 500 });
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

  // Ações em colunas do funil
  if (body.action === "save_column" && body.column) {
    const col = body.column as Column;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      String(col.id || "")
    );
    const colPayload = {
      organization_id: ctx.organizationId,
      title: col.title,
      subtitle: col.subtitle || "",
      dot_color: col.dotColor || "#6c63ff",
      sort_order: typeof col.order === "number" ? col.order : 0,
      updated_at: new Date().toISOString(),
    };
    if (isUuid) {
      const { error } = await ctx.admin
        .from("lead_columns")
        .update(colPayload)
        .eq("id", col.id)
        .eq("organization_id", ctx.organizationId);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    } else {
      const { error } = await ctx.admin
        .from("lead_columns")
        .upsert(
          { ...colPayload, external_id: col.id },
          { onConflict: "organization_id,external_id" }
        );
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "delete_column" && body.columnId) {
    const colId = String(body.columnId).trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(colId);
    let q = ctx.admin
      .from("lead_columns")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("organization_id", ctx.organizationId);
    q = isUuid ? q.eq("id", colId) : q.eq("external_id", colId);
    const { error } = await q;
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "reorder_columns" && Array.isArray(body.columns)) {
    let updatedCols = 0;
    for (const col of body.columns as Column[]) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        String(col.id || "")
      );
      let q = ctx.admin
        .from("lead_columns")
        .update({ sort_order: col.order, updated_at: new Date().toISOString() })
        .eq("organization_id", ctx.organizationId);
      q = isUuid ? q.eq("id", col.id) : q.eq("external_id", col.id);
      const { data, error } = await q.select("id");
      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }
      if (Array.isArray(data) && data.length > 0) {
        updatedCols += data.length;
      } else if (!isUuid && col.id) {
        const { error: upsertErr } = await ctx.admin.from("lead_columns").upsert(
          {
            organization_id: ctx.organizationId,
            external_id: col.id,
            title: col.title || col.id,
            subtitle: col.subtitle || "",
            dot_color: col.dotColor || "#6c63ff",
            sort_order: typeof col.order === "number" ? col.order : 0,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        );
        if (upsertErr) {
          return NextResponse.json({ ok: false, error: upsertErr.message }, { status: 500 });
        }
        updatedCols += 1;
      }
    }
    return NextResponse.json({ ok: true, updatedCount: updatedCols });
  }

  if (body.action === "link_whatsapp") {
    const leadId = String(body.leadId || "").trim();
    const whatsappChatId =
      body.whatsappChatId === null || body.whatsappChatId === ""
        ? null
        : String(body.whatsappChatId).trim();
    const phone = String(body.phone || "").trim();

    if (!leadId) {
      return NextResponse.json({ ok: false, error: "leadId inválido" }, { status: 400 });
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const isUuid = uuidRegex.test(leadId);

    if (whatsappChatId) {
      await ctx.admin
        .from("leads")
        .update({ whatsapp_chat_jid: null, updated_at: new Date().toISOString() })
        .eq("organization_id", ctx.organizationId)
        .eq("whatsapp_chat_jid", whatsappChatId);
    }

    const { data: currentLead } = await ctx.admin
      .from("leads")
      .select("id, phone")
      .eq("organization_id", ctx.organizationId)
      .eq(isUuid ? "id" : "external_id", leadId)
      .maybeSingle();

    if (!currentLead?.id) {
      return NextResponse.json({ ok: false, error: "Card de lead não encontrado" }, { status: 404 });
    }

    const updateFields: Record<string, any> = {
      whatsapp_chat_jid: whatsappChatId,
      updated_label: "Agora",
      updated_at: new Date().toISOString(),
    };
    if (phone && !currentLead.phone) {
      updateFields.phone = phone;
    }

    const { error } = await ctx.admin
      .from("leads")
      .update(updateFields)
      .eq("id", currentLead.id)
      .eq("organization_id", ctx.organizationId);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const leadIds: string[] = Array.isArray(body.leadIds)
    ? body.leadIds.map((id: any) => String(id).trim()).filter(Boolean)
    : body.leadId
    ? [String(body.leadId).trim()]
    : [];
  const targetColumnId = String(body.columnId || "").trim();
  if (leadIds.length === 0 || !targetColumnId) {
    return NextResponse.json({ ok: false, error: "Parâmetros inválidos" }, { status: 400 });
  }

  const colUuid = await resolveColumnUuid(ctx, targetColumnId, body.columnTitle);
  if (!colUuid) {
    return NextResponse.json({ ok: false, error: "Etapa não encontrada" }, { status: 404 });
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const uuidIds = leadIds.filter((id) => uuidRegex.test(id));
  const extIds = leadIds.filter((id) => !uuidRegex.test(id));
  const updatePayload = {
    column_id: colUuid,
    updated_label: "Agora",
    updated_at: new Date().toISOString(),
  };

  const updatedLeadRows: Array<{ id: string }> = [];

  if (uuidIds.length > 0) {
    const { data, error } = await ctx.admin
      .from("leads")
      .update(updatePayload)
      .eq("organization_id", ctx.organizationId)
      .in("id", uuidIds)
      .select("id");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    if (Array.isArray(data)) updatedLeadRows.push(...data);
  }

  if (extIds.length > 0) {
    const { data, error } = await ctx.admin
      .from("leads")
      .update(updatePayload)
      .eq("organization_id", ctx.organizationId)
      .in("external_id", extIds)
      .select("id");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    if (Array.isArray(data)) updatedLeadRows.push(...data);
  }

  if (updatedLeadRows.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Nenhum card foi atualizado no banco (lead não encontrado neste workspace)." },
      { status: 404 }
    );
  }

  // Sincronizar crm_deals vinculados para manter Dashboard/Equipe/Relatórios consistentes
  const resolvedLeadUuids = updatedLeadRows.map((r) => r.id);
  const { data: fullUpdatedLeads } = await ctx.admin
    .from("leads")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .in("id", resolvedLeadUuids);

  for (const lr of fullUpdatedLeads || []) {
    const dealSync = await syncLeadRowToCrmDeals(ctx, lr, body.columnTitle);
    if (!dealSync.ok) {
      return NextResponse.json(
        { ok: false, error: dealSync.error || "Erro ao sincronizar etapa em crm_deals" },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ ok: true, updatedCount: updatedLeadRows.length });
}

export async function DELETE(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));
  const { searchParams } = new URL(request.url);
  const queryId = searchParams.get("id");
  const leadIds: string[] = Array.isArray(body.leadIds)
    ? body.leadIds.map((id: any) => String(id).trim()).filter(Boolean)
    : queryId
    ? [queryId.trim()]
    : [];

  if (leadIds.length === 0) {
    return NextResponse.json({ ok: false, error: "Informe leadIds" }, { status: 400 });
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const uuidIds = leadIds.filter((id) => uuidRegex.test(id));
  const extIds = leadIds.filter((id) => !uuidRegex.test(id));
  const softDeletePayload = {
    deleted_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const deletedLeadRows: Array<{ id: string }> = [];

  if (uuidIds.length > 0) {
    const { data, error } = await ctx.admin
      .from("leads")
      .update(softDeletePayload)
      .eq("organization_id", ctx.organizationId)
      .in("id", uuidIds)
      .select("id");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    if (Array.isArray(data)) deletedLeadRows.push(...data);
  }

  if (extIds.length > 0) {
    const { data, error } = await ctx.admin
      .from("leads")
      .update(softDeletePayload)
      .eq("organization_id", ctx.organizationId)
      .in("external_id", extIds)
      .select("id");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    if (Array.isArray(data)) deletedLeadRows.push(...data);
  }

  if (deletedLeadRows.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Nenhum card foi excluído no banco (lead não encontrado neste workspace)." },
      { status: 404 }
    );
  }

  const deletedUuids = deletedLeadRows.map((r) => r.id);
  const { error: dealDelErr } = await ctx.admin
    .from("crm_deals")
    .update({ deleted_at: softDeletePayload.deleted_at, updated_at: softDeletePayload.updated_at })
    .eq("organization_id", ctx.organizationId)
    .in("lead_id", deletedUuids);

  if (dealDelErr) {
    return NextResponse.json({ ok: false, error: dealDelErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deletedCount: deletedLeadRows.length });
}
