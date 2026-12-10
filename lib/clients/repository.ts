import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ClientItem, ClientStatus } from "@/components/clientes/types";
import {
  buildPhoneCanonicalVariants,
  formatDocumentDisplay,
  normalizeAndValidateDocument,
  normalizeEmailCanonical,
  normalizeOriginChannel,
  normalizePhoneCanonical,
} from "./normalize";

export function mapDbRowToClientItem(row: any): ClientItem {
  return {
    id: row.id,
    name: row.crm_name || row.name || "",
    crmName: row.crm_name || row.name || "",
    contact: row.contact_name || "",
    email: row.email || "",
    phone: row.phone || "",
    document: row.document_canonical ? formatDocumentDisplay(row.document_canonical) : row.document || "",
    phoneCanonical: row.phone_canonical || null,
    emailCanonical: row.email_canonical || null,
    documentCanonical: row.document_canonical || null,
    originChannel: row.origin_channel || "nao_informado",
    ownerId: row.owner_id || null,
    ownerName: row.owner_name || "",
    tags: Array.isArray(row.tags) ? row.tags : [],
    isArchived: Boolean(row.is_archived),
    isBlocked: Boolean(row.is_blocked),
    lastInteractionAt: row.last_interaction_at || null,
    deletedAt: row.deleted_at || null,
    segment: row.segment || "Outro",
    status: (row.status as ClientStatus) || "ativo",
    manualBilled: Number(row.manual_billed || 0),
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function resolveClientOrgContext(userId: string): Promise<{
  organizationId: string | null;
  userId: string | null;
}> {
  const admin = createSupabaseAdminClient();
  if (!admin) return { organizationId: null, userId: null };
  const validUuid = /^[0-9a-f-]{36}$/i.test(userId) ? userId : null;

  let requestedOrgId: string | null = null;
  try {
    const { cookies, headers } = await import("next/headers");
    requestedOrgId =
      headers().get("x-sumios-org-id") ||
      cookies().get("sumios_org_id")?.value ||
      null;
  } catch {}

  if (!validUuid) {
    return { organizationId: null, userId: null };
  }

  if (requestedOrgId) {
    const { data: activeMember } = await admin
      .from("organization_members")
      .select("organization_id, status")
      .eq("user_id", validUuid)
      .eq("organization_id", requestedOrgId)
      .limit(1)
      .maybeSingle();
    if (activeMember?.organization_id && activeMember.status !== "suspended") {
      return { organizationId: activeMember.organization_id, userId: validUuid };
    }
    return { organizationId: null, userId: validUuid };
  }

  const { data: member } = await admin
    .from("organization_members")
    .select("organization_id, status")
    .eq("user_id", validUuid)
    .neq("status", "suspended")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (member?.organization_id) {
    return { organizationId: member.organization_id, userId: validUuid };
  }

  return { organizationId: null, userId: validUuid };
}

export async function recordClientAuditInDb(params: {
  organizationId: string | null;
  clientId: string;
  actorUserId: string | null;
  action: string;
  details?: Record<string, any>;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin.from("client_audit_logs").insert({
      organization_id: params.organizationId,
      client_id: params.clientId,
      actor_user_id: params.actorUserId,
      action: params.action,
      details: params.details || {},
    });
  } catch {}
}

export async function findDuplicateClientInDb(
  organizationId: string,
  params: {
    phoneCanonical: string | null;
    emailCanonical: string | null;
    documentCanonical: string | null;
    excludeId?: string;
  }
): Promise<{ client: ClientItem; field: "phone" | "email" | "document" } | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const phoneVariants = buildPhoneCanonicalVariants(params.phoneCanonical);
  if (phoneVariants.length > 0) {
    let q = admin
      .from("clients")
      .select("*")
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .in("phone_canonical", phoneVariants)
      .limit(1);
    if (params.excludeId) q = q.neq("id", params.excludeId);
    const { data } = await q;
    if (data && data[0]) {
      return { client: mapDbRowToClientItem(data[0]), field: "phone" };
    }
  }

  if (params.emailCanonical) {
    let q = admin
      .from("clients")
      .select("*")
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .eq("email_canonical", params.emailCanonical)
      .limit(1);
    if (params.excludeId) q = q.neq("id", params.excludeId);
    const { data } = await q;
    if (data && data[0]) {
      return { client: mapDbRowToClientItem(data[0]), field: "email" };
    }
  }

  if (params.documentCanonical) {
    let q = admin
      .from("clients")
      .select("*")
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .eq("document_canonical", params.documentCanonical)
      .limit(1);
    if (params.excludeId) q = q.neq("id", params.excludeId);
    const { data } = await q;
    if (data && data[0]) {
      return { client: mapDbRowToClientItem(data[0]), field: "document" };
    }
  }

  return null;
}

export async function createOrUpdateClientInDb(
  rawUserId: string,
  input: Partial<ClientItem> & { id?: string; forceOverwrite?: boolean }
): Promise<{
  ok: boolean;
  status: number;
  client?: ClientItem;
  duplicateConflict?: { field: "phone" | "email" | "document"; existingClient: ClientItem };
  error?: string;
}> {
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, status: 500, error: "Supabase não configurado." };

  const ctx = await resolveClientOrgContext(rawUserId);
  if (!ctx.organizationId) {
    return { ok: false, status: 400, error: "Organização não encontrada." };
  }

  const name = String(input.crmName || input.name || "").trim();
  if (!name) {
    return { ok: false, status: 400, error: "Nome do cliente/empresa é obrigatório." };
  }

  const phoneCanonical = normalizePhoneCanonical(input.phone);
  const emailCanonical = normalizeEmailCanonical(input.email);
  const docResult = normalizeAndValidateDocument(input.document);
  if (!docResult.valid) {
    return { ok: false, status: 400, error: docResult.error };
  }

  const isUuidId = Boolean(input.id && /^[0-9a-f-]{36}$/i.test(input.id));
  const dup = await findDuplicateClientInDb(ctx.organizationId, {
    phoneCanonical,
    emailCanonical,
    documentCanonical: docResult.canonical,
    excludeId: isUuidId ? input.id : undefined,
  });

  if (dup && !input.forceOverwrite) {
    return {
      ok: false,
      status: 409,
      duplicateConflict: { field: dup.field, existingClient: dup.client },
      error: `Já existe um cliente ativo com o mesmo ${
        dup.field === "phone" ? "telefone" : dup.field === "email" ? "e-mail" : "CPF/CNPJ"
      }.`,
    };
  }

  const nowIso = new Date().toISOString();
  const payload: Record<string, any> = {
    organization_id: ctx.organizationId,
    name,
    crm_name: name,
    contact_name: String(input.contact || "").trim(),
    email: String(input.email || "").trim(),
    email_canonical: emailCanonical,
    phone: String(input.phone || "").trim(),
    phone_canonical: phoneCanonical,
    document: docResult.canonical || "",
    document_canonical: docResult.canonical,
    origin_channel: normalizeOriginChannel(input.originChannel),
    owner_id: input.ownerId && /^[0-9a-f-]{36}$/i.test(input.ownerId) ? input.ownerId : null,
    owner_name: String(input.ownerName || "").trim(),
    tags: Array.isArray(input.tags) ? input.tags : [],
    segment: input.segment || "Outro",
    status: input.status || "ativo",
    is_archived: input.status === "arquivado" ? true : Boolean(input.isArchived),
    is_blocked: input.status === "bloqueado" ? true : Boolean(input.isBlocked),
    manual_billed: Number(input.manualBilled || 0),
    notes: String(input.notes || "").trim(),
    updated_at: nowIso,
  };

  if (isUuidId) {
    const { data, error } = await admin
      .from("clients")
      .update(payload)
      .eq("id", input.id)
      .eq("organization_id", ctx.organizationId)
      .select("*")
      .single();

    if (error || !data) {
      return { ok: false, status: 500, error: error?.message || "Erro ao atualizar cliente." };
    }
    await recordClientAuditInDb({
      organizationId: ctx.organizationId,
      clientId: data.id,
      actorUserId: ctx.userId,
      action: "update",
      details: { name },
    });
    return { ok: true, status: 200, client: mapDbRowToClientItem(data) };
  }

  const { data, error } = await admin
    .from("clients")
    .insert({
      ...payload,
      external_id: input.id || `cli-${Date.now()}`,
      created_by: ctx.userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar cliente." };
  }
  await recordClientAuditInDb({
    organizationId: ctx.organizationId,
    clientId: data.id,
    actorUserId: ctx.userId,
    action: "create",
    details: { name },
  });
  return { ok: true, status: 201, client: mapDbRowToClientItem(data) };
}

export async function sanitizeClientsInDb(
  rawUserId: string,
  legacyClients: Partial<ClientItem>[] = []
): Promise<{ normalizedExisting: number; importedLegacy: number; skippedDuplicates: number }> {
  const admin = createSupabaseAdminClient();
  if (!admin) return { normalizedExisting: 0, importedLegacy: 0, skippedDuplicates: 0 };
  const ctx = await resolveClientOrgContext(rawUserId);
  if (!ctx.organizationId) return { normalizedExisting: 0, importedLegacy: 0, skippedDuplicates: 0 };

  let normalizedExisting = 0;
  let importedLegacy = 0;
  let skippedDuplicates = 0;

  const { data: existingRows } = await admin
    .from("clients")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .is("deleted_at", null);

  for (const row of existingRows || []) {
    const phoneCanonical = normalizePhoneCanonical(row.phone);
    const emailCanonical = normalizeEmailCanonical(row.email);
    const docRes = normalizeAndValidateDocument(row.document);
    const crmName = row.crm_name || row.contact_name || row.name || "";

    if (
      phoneCanonical !== row.phone_canonical ||
      emailCanonical !== row.email_canonical ||
      docRes.canonical !== row.document_canonical ||
      crmName !== row.crm_name
    ) {
      await admin
        .from("clients")
        .update({
          crm_name: crmName,
          phone_canonical: phoneCanonical,
          email_canonical: emailCanonical,
          document_canonical: docRes.canonical,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      normalizedExisting++;
    }
  }

  for (const leg of legacyClients) {
    if (!leg.name?.trim()) continue;
    const res = await createOrUpdateClientInDb(rawUserId, leg);
    if (res.ok) importedLegacy++;
    else if (res.duplicateConflict) skippedDuplicates++;
  }

  return { normalizedExisting, importedLegacy, skippedDuplicates };
}

// ─── Fase 2: Paginação Server-Side, Busca Indexada, Filtros & Ficha 360° ─────

export interface ClientQueryFilters {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: string;
  ownerId?: string;
  originChannel?: string;
  tags?: string[];
  tagMode?: "any" | "all";
  hasWhatsapp?: "all" | "yes" | "no";
  hasEmail?: "all" | "yes" | "no";
  inactiveDays?: number;
  periodFrom?: string;
  periodTo?: string;
  sortBy?: "name" | "created_at" | "last_interaction_at" | "owner_name" | "manual_billed";
  sortDir?: "asc" | "desc";
  trash?: boolean;
  allMatchingIdsOnly?: boolean;
}

export async function queryClientsServerSideInDb(
  rawUserId: string,
  filters: ClientQueryFilters
): Promise<{
  clients: ClientItem[];
  totalActive: number;
  filteredTotal: number;
  newInPeriod: number;
  page: number;
  pageSize: number;
  matchingIds?: string[];
}> {
  const admin = createSupabaseAdminClient();
  const page = Math.max(1, Number(filters.page || 1));
  const pageSize = Math.min(100, Math.max(10, Number(filters.pageSize || 25)));
  if (!admin) {
    return { clients: [], totalActive: 0, filteredTotal: 0, newInPeriod: 0, page, pageSize };
  }

  const ctx = await resolveClientOrgContext(rawUserId);
  if (!ctx.organizationId) {
    return { clients: [], totalActive: 0, filteredTotal: 0, newInPeriod: 0, page, pageSize };
  }

  let query = admin
    .from("clients")
    .select("*", { count: "exact" })
    .eq("organization_id", ctx.organizationId);

  if (filters.trash) {
    query = query.not("deleted_at", "is", null);
  } else {
    query = query.is("deleted_at", null);
  }

  if (filters.status && filters.status !== "todos") {
    if (filters.status === "arquivado") query = query.eq("is_archived", true);
    else if (filters.status === "bloqueado") query = query.eq("is_blocked", true);
    else query = query.eq("status", filters.status);
  }

  if (filters.ownerId) {
    if (filters.ownerId === "unassigned") query = query.is("owner_id", null);
    else query = query.eq("owner_id", filters.ownerId);
  }

  if (filters.originChannel && filters.originChannel !== "all") {
    query = query.eq("origin_channel", normalizeOriginChannel(filters.originChannel));
  }

  if (filters.hasWhatsapp === "yes") query = query.not("phone_canonical", "is", null);
  else if (filters.hasWhatsapp === "no") query = query.is("phone_canonical", null);

  if (filters.hasEmail === "yes") query = query.not("email_canonical", "is", null);
  else if (filters.hasEmail === "no") query = query.is("email_canonical", null);

  if (filters.inactiveDays && filters.inactiveDays > 0) {
    const cutoff = new Date(Date.now() - filters.inactiveDays * 86400 * 1000).toISOString();
    query = query.or(`last_interaction_at.is.null,last_interaction_at.lt.${cutoff}`);
  }

  if (filters.periodFrom) query = query.gte("created_at", filters.periodFrom);
  if (filters.periodTo) query = query.lte("created_at", filters.periodTo);

  if (filters.tags && filters.tags.length > 0) {
    if (filters.tagMode === "all") {
      query = query.contains("tags", filters.tags);
    } else {
      query = query.overlaps("tags", filters.tags);
    }
  }

  const q = (filters.q || "").trim();
  if (q) {
    const digits = q.replace(/\D/g, "");
    const safeQ = q.replace(/[%_,]/g, "");
    const orParts = [
      `name.ilike.%${safeQ}%`,
      `crm_name.ilike.%${safeQ}%`,
      `contact_name.ilike.%${safeQ}%`,
      `email_canonical.ilike.%${safeQ}%`,
      `segment.ilike.%${safeQ}%`,
    ];
    if (digits.length >= 3) {
      orParts.push(`phone_canonical.ilike.%${digits}%`);
      orParts.push(`document_canonical.ilike.%${digits}%`);
    }
    query = query.or(orParts.join(","));
  }

  const sortCol = filters.sortBy || "created_at";
  const ascending = filters.sortDir === "asc";
  query = query.order(sortCol, { ascending, nullsFirst: false });

  if (filters.allMatchingIdsOnly) {
    const { data: idRows } = await query;
    return {
      clients: [],
      totalActive: 0,
      filteredTotal: (idRows || []).length,
      newInPeriod: 0,
      page,
      pageSize,
      matchingIds: (idRows || []).map((r: any) => r.id),
    };
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400 * 1000).toISOString();

  const [pageRes, totalActiveRes, newPeriodRes] = await Promise.all([
    query.range(from, to),
    admin
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null),
    admin
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .gte("created_at", filters.periodFrom || thirtyDaysAgo),
  ]);

  return {
    clients: (pageRes.data || []).map(mapDbRowToClientItem),
    totalActive: totalActiveRes.count || 0,
    filteredTotal: pageRes.count || 0,
    newInPeriod: newPeriodRes.count || 0,
    page,
    pageSize,
  };
}

export interface UnifiedTimelineEvent {
  id: string;
  kind: "whatsapp" | "email" | "calendar" | "deal" | "activity" | "project" | "audit";
  title: string;
  description: string;
  timestamp: string;
}

export async function getClient360InDb(
  rawUserId: string,
  clientId: string
): Promise<{
  client: ClientItem | null;
  financialSummary: { totalWon: number; openPipeline: number; dealsCount: number };
  deals: any[];
  timeline: UnifiedTimelineEvent[];
}> {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return {
      client: null,
      financialSummary: { totalWon: 0, openPipeline: 0, dealsCount: 0 },
      deals: [],
      timeline: [],
    };
  }

  const ctx = await resolveClientOrgContext(rawUserId);
  if (!ctx.organizationId) {
    return {
      client: null,
      financialSummary: { totalWon: 0, openPipeline: 0, dealsCount: 0 },
      deals: [],
      timeline: [],
    };
  }
  const { data: row } = await admin
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!row) {
    return {
      client: null,
      financialSummary: { totalWon: 0, openPipeline: 0, dealsCount: 0 },
      deals: [],
      timeline: [],
    };
  }

  const client = mapDbRowToClientItem(row);
  const timeline: UnifiedTimelineEvent[] = [];

  // 1. Negócios / Leads vinculados
  const leadFilters: string[] = [`client_id.eq.${client.id}`];
  if (client.emailCanonical) leadFilters.push(`email.ilike.${client.emailCanonical}`);
  if (client.phoneCanonical) leadFilters.push(`phone.ilike.%${client.phoneCanonical.slice(-8)}%`);

  const { data: leads } = await admin
    .from("leads")
    .select("id, title, value, column_id, won_at, lost_at, created_at, updated_at")
    .eq("organization_id", row.organization_id)
    .is("deleted_at", null)
    .or(leadFilters.join(","));

  let totalWon = Number(client.manualBilled || 0);
  let openPipeline = 0;
  for (const l of leads || []) {
    const val = Number(l.value || 0);
    if (l.won_at || l.column_id === "fechou") totalWon += val;
    else if (!l.lost_at) openPipeline += val;

    timeline.push({
      id: `deal-${l.id}`,
      kind: "deal",
      title: `Negócio: ${l.title}`,
      description: `Etapa: ${l.column_id || "Funil"} · Valor: R$ ${val.toLocaleString("pt-BR")}`,
      timestamp: l.updated_at || l.created_at,
    });
  }

  // 2. Mensagens de WhatsApp via phone_canonical
  if (client.phoneCanonical) {
    const variants = buildPhoneCanonicalVariants(client.phoneCanonical);
    const { data: wppContacts } = await admin
      .from("whatsapp_contacts")
      .select("id, canonical_jid")
      .eq("organization_id", row.organization_id)
      .in("phone_canonical", variants);

    const jids = (wppContacts || []).map((c: any) => c.canonical_jid).filter(Boolean);
    if (jids.length > 0) {
      const { data: chats } = await admin
        .from("whatsapp_chats")
        .select("id")
        .eq("organization_id", row.organization_id)
        .in("chat_jid", jids);
      const chatIds = (chats || []).map((c: any) => c.id);
      if (chatIds.length > 0) {
        const { data: wppMsgs } = await admin
          .from("whatsapp_messages")
          .select("id, sender, text, sent_at, message_kind")
          .eq("organization_id", row.organization_id)
          .in("chat_id", chatIds)
          .is("deleted_at", null)
          .order("sent_at", { ascending: false })
          .limit(20);

        for (const m of wppMsgs || []) {
          timeline.push({
            id: `wpp-${m.id}`,
            kind: "whatsapp",
            title: m.message_kind === "internal_note" ? "Nota interna (WhatsApp)" : m.sender === "me" ? "WhatsApp enviado" : "WhatsApp recebido",
            description: String(m.text || "[Mídia]").slice(0, 140),
            timestamp: m.sent_at,
          });
        }
      }
    }
  }

  // 3. E-mails via email_canonical
  if (client.emailCanonical) {
    const { data: emails } = await admin
      .from("email_messages")
      .select("id, subject, snippet, sender_email, sent_at, message_kind")
      .eq("organization_id", row.organization_id)
      .is("deleted_at", null)
      .ilike("sender_email", `%${client.emailCanonical}%`)
      .order("sent_at", { ascending: false })
      .limit(15);

    for (const em of emails || []) {
      timeline.push({
        id: `eml-${em.id}`,
        kind: "email",
        title: `E-mail: ${em.subject || "(Sem assunto)"}`,
        description: em.snippet || em.sender_email || "",
        timestamp: em.sent_at,
      });
    }
  }

  // 4. Compromissos do Calendário
  const { data: calEvents } = await admin
    .from("calendar_events")
    .select("id, title, start_at, status, category")
    .eq("organization_id", row.organization_id)
    .ilike("client_name", `%${client.name}%`)
    .order("start_at", { ascending: false })
    .limit(15);

  for (const ev of calEvents || []) {
    timeline.push({
      id: `cal-${ev.id}`,
      kind: "calendar",
      title: `Agenda: ${ev.title}`,
      description: `${ev.category || "Compromisso"} · Status: ${ev.status || "scheduled"}`,
      timestamp: ev.start_at,
    });
  }

  // 5. Projetos do Cliente (Pós-venda e Entregas)
  const { data: clientProjects } = await admin
    .from("projects")
    .select("id, code, title, status, progress_percent, due_date, updated_at, created_at")
    .eq("organization_id", row.organization_id)
    .eq("client_id", client.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(15);

  for (const prj of clientProjects || []) {
    timeline.push({
      id: `prj-${prj.id}`,
      kind: "project",
      title: `Projeto ${prj.code ? `${prj.code} · ` : ""}${prj.title}`,
      description: `Status: ${prj.status || "onboarding"} · Progresso: ${prj.progress_percent ?? 0}%${prj.due_date ? ` · Prazo: ${prj.due_date}` : ""}`,
      timestamp: prj.updated_at || prj.created_at,
    });
  }

  // 6. Log de Auditoria do Cliente
  const { data: audits } = await admin
    .from("client_audit_logs")
    .select("id, action, details, created_at")
    .eq("organization_id", row.organization_id)
    .eq("client_id", client.id)
    .order("created_at", { ascending: false })
    .limit(20);

  for (const a of audits || []) {
    timeline.push({
      id: `aud-${a.id}`,
      kind: "audit",
      title: `Registro: ${a.action}`,
      description: JSON.stringify(a.details || {}),
      timestamp: a.created_at,
    });
  }

  timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    client,
    financialSummary: {
      totalWon,
      openPipeline,
      dealsCount: (leads || []).length,
    },
    deals: leads || [],
    timeline,
  };
}

// ─── Fase 3: Ações em Massa, Lixeira/Restauração & Merge Transacional ────────

export async function bulkClientActionInDb(
  rawUserId: string,
  params: {
    clientIds: string[];
    action:
      | "editFields"
      | "addTags"
      | "removeTags"
      | "replaceTags"
      | "createOrMoveDeals"
      | "archive"
      | "unarchive"
      | "block"
      | "unblock"
      | "softDelete"
      | "restore"
      | "hardDelete";
    payload?: Record<string, any>;
  }
): Promise<{ processed: number }> {
  const admin = createSupabaseAdminClient();
  if (!admin || params.clientIds.length === 0) return { processed: 0 };

  const ctx = await resolveClientOrgContext(rawUserId);
  if (!ctx.organizationId) return { processed: 0 };

  const nowIso = new Date().toISOString();
  const ids = params.clientIds;
  const p = params.payload || {};

  if (params.action === "editFields") {
    const patch: Record<string, any> = { updated_at: nowIso };
    if (p.ownerId !== undefined) patch.owner_id = p.ownerId || null;
    if (p.ownerName !== undefined) patch.owner_name = p.ownerName || "";
    if (p.originChannel !== undefined) patch.origin_channel = normalizeOriginChannel(p.originChannel);
    if (p.status !== undefined) patch.status = p.status;
    if (p.segment !== undefined) patch.segment = p.segment;
    await admin
      .from("clients")
      .update(patch)
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);
  } else if (
    params.action === "addTags" ||
    params.action === "removeTags" ||
    params.action === "replaceTags"
  ) {
    const targetTags: string[] = Array.isArray(p.tags)
      ? p.tags.map((t: any) => String(t).trim()).filter(Boolean)
      : [];
    const { data: rows } = await admin
      .from("clients")
      .select("id, tags")
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);

    for (const r of rows || []) {
      const cur: string[] = Array.isArray(r.tags) ? r.tags : [];
      let next = cur;
      if (params.action === "addTags") next = Array.from(new Set([...cur, ...targetTags]));
      else if (params.action === "removeTags") next = cur.filter((t) => !targetTags.includes(t));
      else next = targetTags;

      await admin
        .from("clients")
        .update({ tags: next, updated_at: nowIso })
        .eq("id", r.id);
    }
  } else if (params.action === "createOrMoveDeals") {
    const columnId = String(p.columnId || "chegou");
    const { data: rows } = await admin
      .from("clients")
      .select("id, name, crm_name, email, phone")
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);

    for (const r of rows || []) {
      const { data: existingDeals } = await admin
        .from("leads")
        .select("id")
        .eq("organization_id", ctx.organizationId)
        .eq("client_id", r.id)
        .is("deleted_at", null)
        .is("won_at", null)
        .is("lost_at", null);

      if (existingDeals && existingDeals.length > 0) {
        await admin
          .from("leads")
          .update({ column_id: columnId, updated_at: nowIso })
          .in("id", existingDeals.map((d: any) => d.id));
      } else {
        await admin.from("leads").insert({
          organization_id: ctx.organizationId,
          client_id: r.id,
          title: `Oportunidade · ${r.crm_name || r.name}`,
          client_name: r.crm_name || r.name,
          email: r.email || "",
          phone: r.phone || "",
          column_id: columnId,
          external_id: `lead-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        });
      }
    }
  } else if (params.action === "archive" || params.action === "unarchive") {
    const isArch = params.action === "archive";
    await admin
      .from("clients")
      .update({
        is_archived: isArch,
        status: isArch ? "arquivado" : "ativo",
        updated_at: nowIso,
      })
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);
  } else if (params.action === "block" || params.action === "unblock") {
    const isBlk = params.action === "block";
    await admin
      .from("clients")
      .update({
        is_blocked: isBlk,
        status: isBlk ? "bloqueado" : "ativo",
        updated_at: nowIso,
      })
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);
  } else if (params.action === "softDelete") {
    await admin
      .from("clients")
      .update({
        deleted_at: nowIso,
        deleted_by: ctx.userId,
        updated_at: nowIso,
      })
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);
  } else if (params.action === "restore") {
    await admin
      .from("clients")
      .update({
        deleted_at: null,
        deleted_by: null,
        updated_at: nowIso,
      })
      .eq("organization_id", ctx.organizationId)
      .in("id", ids);
  } else if (params.action === "hardDelete") {
    await admin
      .from("clients")
      .delete()
      .eq("organization_id", ctx.organizationId)
      .in("id", ids)
      .not("deleted_at", "is", null);
  }

  return { processed: ids.length };
}

export async function mergeClientsInDb(
  rawUserId: string,
  params: {
    primaryId: string;
    secondaryIds: string[];
    resolvedFields?: Partial<ClientItem>;
  }
): Promise<{ ok: boolean; error?: string }> {
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, error: "Supabase não configurado." };

  const ctx = await resolveClientOrgContext(rawUserId);
  if (!ctx.organizationId) return { ok: false, error: "Organização não encontrada." };

  const secondaryIds = params.secondaryIds.filter((id) => id && id !== params.primaryId);
  if (secondaryIds.length === 0) return { ok: false, error: "Selecione pelo menos dois clientes." };

  const nowIso = new Date().toISOString();

  // 1. Atualizar campos escolhidos no contato principal
  if (params.resolvedFields) {
    await createOrUpdateClientInDb(rawUserId, {
      ...params.resolvedFields,
      id: params.primaryId,
      forceOverwrite: true,
    });
  }

  // 2. Reatribuir negócios (leads) e threads de e-mail para o principal
  await admin
    .from("leads")
    .update({ client_id: params.primaryId, updated_at: nowIso })
    .eq("organization_id", ctx.organizationId)
    .in("client_id", secondaryIds);

  await admin
    .from("email_threads")
    .update({ contact_id: params.primaryId, updated_at: nowIso })
    .in("contact_id", secondaryIds);

  // 3. Registrar auditoria e fazer soft delete + merged_into_contact_id nos secundários
  await admin
    .from("clients")
    .update({
      merged_into_contact_id: params.primaryId,
      deleted_at: nowIso,
      deleted_by: ctx.userId,
      updated_at: nowIso,
    })
    .eq("organization_id", ctx.organizationId)
    .in("id", secondaryIds);

  await recordClientAuditInDb({
    organizationId: ctx.organizationId,
    clientId: params.primaryId,
    actorUserId: ctx.userId,
    action: "merge",
    details: { mergedSecondaryIds: secondaryIds },
  });

  return { ok: true };
}

