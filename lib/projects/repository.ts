import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ClientItem } from "@/components/clientes/types";
import {
  normalizeEmailCanonical,
  normalizeOriginChannel,
  normalizePhoneCanonical,
} from "@/lib/clients/normalize";
import {
  findDuplicateClientInDb,
  mapDbRowToClientItem,
  recordClientAuditInDb,
  resolveClientOrgContext,
} from "@/lib/clients/repository";
import {
  addBusinessDays,
  computeProjectHealth,
  computeWaitingClientTimers,
  isValidProjectStatus,
  ProjectHealthStatus,
  ProjectPriority,
  ProjectStatus,
  ProjectType,
  stageIdToStatus,
  statusToStageId,
  validateStatusTransition,
  VALID_PROJECT_PRIORITIES,
} from "./state-machine";

export interface ProjectDto {
  id: string;
  organizationId: string;
  code: string | null;
  title: string;
  description: string;
  clientId: string | null;
  clientName: string;
  dealId: string | null;
  sourceLeadId: string | null;
  ownerId: string | null;
  ownerName: string;
  status: ProjectStatus;
  stageId: string;
  columnId: string;
  projectType: ProjectType;
  priority: ProjectPriority;
  progressMode: "auto" | "manual";
  progressPercent: number;
  healthStatus: ProjectHealthStatus;
  contractValueCents: number;
  amount: number;
  paidAmount: number;
  paymentStatus: "pago" | "pendente" | "parcelado";
  startDate: string | null;
  dueDate: string | null;
  tags: string[];
  isAdditionalPhase: boolean;
  waitingClientSince: string | null;
  waitingClientTotalSeconds: number;
  pausedAt: string | null;
  completedAt: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_RE.test(value.trim()));
}

function parseMoneyNumber(raw: unknown): number | null {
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

function resolveContractValueCents(
  centsCandidates: unknown[],
  reaisCandidates: unknown[]
): number {
  for (const c of centsCandidates) {
    const n = parseMoneyNumber(c);
    if (n !== null && n > 0) return Math.round(n);
  }
  for (const r of reaisCandidates) {
    const n = parseMoneyNumber(r);
    if (n !== null && n > 0) return Math.round(n * 100);
  }
  return 0;
}

export function mapProjectRow(row: any, ownerName = "", overdueCriticalTasks = 0): ProjectDto {
  const status: ProjectStatus = isValidProjectStatus(row.status)
    ? row.status
    : stageIdToStatus(row.column_id || "iniciacao");
  const progressPercent = Math.max(0, Math.min(100, Math.round(Number(row.progress_percent || 0))));
  const contractValueCents = resolveContractValueCents(
    [row.contract_value_cents, row.total_cents, row.amount_cents],
    [row.amount, row.value]
  );

  return {
    id: row.id,
    organizationId: row.organization_id,
    code: row.code || null,
    title: row.title || "",
    description: row.description || "",
    clientId: row.client_id || null,
    clientName: row.client_name || "",
    dealId: row.deal_id || null,
    sourceLeadId: row.source_lead_id || null,
    ownerId: row.owner_id || null,
    ownerName,
    status,
    stageId: row.stage_id || row.column_id || statusToStageId(status),
    columnId: row.column_id || statusToStageId(status),
    projectType: (row.project_type as ProjectType) || "other",
    priority: VALID_PROJECT_PRIORITIES.includes(row.priority) ? row.priority : "medium",
    progressMode: row.progress_mode === "manual" ? "manual" : "auto",
    progressPercent,
    healthStatus: computeProjectHealth({
      status,
      dueDate: row.due_date || null,
      progressPercent,
      overdueCriticalTasksCount: overdueCriticalTasks,
    }),
    contractValueCents,
    amount: Number((contractValueCents / 100).toFixed(2)),
    paidAmount: Number(row.paid_amount || 0),
    paymentStatus: row.payment_status || "pendente",
    startDate: row.start_date || null,
    dueDate: row.due_date || null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    isAdditionalPhase: Boolean(row.is_additional_phase),
    waitingClientSince: row.waiting_client_since || null,
    waitingClientTotalSeconds: Number(row.waiting_client_total_seconds || 0),
    pausedAt: row.paused_at || null,
    completedAt: row.completed_at || null,
    archivedAt: row.archived_at || null,
    deletedAt: row.deleted_at || null,
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function generateNextProjectCode(admin: any, organizationId: string): Promise<string> {
  const { data } = await admin
    .from("projects")
    .select("code")
    .eq("organization_id", organizationId)
    .not("code", "is", null)
    .order("created_at", { ascending: false })
    .limit(50);

  let maxNum = 0;
  for (const row of data || []) {
    const match = String(row.code || "").match(/^PRJ-(\d+)$/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `PRJ-${String(maxNum + 1).padStart(3, "0")}`;
}

async function recordProjectHistory(
  admin: any,
  params: {
    organizationId: string;
    projectId: string;
    fieldName: "status" | "stage_id" | "owner_id" | "due_date" | "archived_at" | "deleted_at" | "created";
    oldValue: string | null;
    newValue: string | null;
    reason?: string;
    changedBy: string | null;
  }
) {
  await admin.from("project_status_history").insert({
    organization_id: params.organizationId,
    project_id: params.projectId,
    field_name: params.fieldName,
    old_value: params.oldValue,
    new_value: params.newValue,
    reason: params.reason || "",
    changed_by: params.changedBy,
  });
}

export async function createProjectInDb(
  rawUserId: string,
  input: {
    title: string;
    description?: string;
    clientId?: string | null;
    clientName?: string;
    dealId?: string | null;
    sourceLeadId?: string | null;
    ownerId?: string | null;
    status?: ProjectStatus;
    stageId?: string;
    projectType?: ProjectType;
    priority?: ProjectPriority;
    contractValueCents?: number;
    total_cents?: number;
    totalCents?: number;
    amount_cents?: number;
    amountCents?: number;
    amount?: number;
    value?: number;
    startDate?: string | null;
    dueDate?: string | null;
    tags?: string[];
    notes?: string;
    isAdditionalPhase?: boolean;
  }
): Promise<{
  ok: boolean;
  status: number;
  project?: ProjectDto;
  existingProject?: ProjectDto;
  error?: string;
}> {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const title = String(input.title || "").trim();
  if (!title) {
    return { ok: false, status: 400, error: "Título do projeto é obrigatório." };
  }

  // Trava idempotente por deal_id (a menos que seja fase adicional explícita)
  if (input.dealId && !input.isAdditionalPhase) {
    const { data: existing } = await admin
      .from("projects")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("deal_id", input.dealId)
      .eq("is_additional_phase", false)
      .is("deleted_at", null)
      .maybeSingle();

    if (existing) {
      return {
        ok: false,
        status: 409,
        error: "Este negócio ganho já possui um projeto ativo vinculado.",
        existingProject: mapProjectRow(existing),
      };
    }
  }

  // Resolver client_id válido se informado
  let resolvedClientId = input.clientId || null;
  let resolvedClientName = String(input.clientName || "").trim();

  if (resolvedClientId) {
    const { data: clientRow } = await admin
      .from("clients")
      .select("id, crm_name, name")
      .eq("organization_id", ctx.organizationId)
      .eq("id", resolvedClientId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!clientRow) {
      return { ok: false, status: 400, error: "Cliente informado não encontrado." };
    }
    if (!resolvedClientName) {
      resolvedClientName = clientRow.crm_name || clientRow.name || "";
    }
  }

  const code = await generateNextProjectCode(admin, ctx.organizationId);
  const status: ProjectStatus =
    input.status && isValidProjectStatus(input.status) ? input.status : "onboarding";
  const stageId = input.stageId || statusToStageId(status);
  const columnId = ["iniciacao", "desenvolvimento", "aguardando", "finalizado"].includes(stageId)
    ? stageId
    : statusToStageId(status);

  const contractValueCents = resolveContractValueCents(
    [
      input.contractValueCents,
      input.total_cents,
      input.totalCents,
      input.amount_cents,
      input.amountCents,
    ],
    [input.amount, input.value]
  );

  const safeSourceLeadId = isUuid(input.sourceLeadId) ? input.sourceLeadId.trim() : null;
  const safeDealId = isUuid(input.dealId) ? input.dealId.trim() : null;
  const safeOwnerId = isUuid(input.ownerId)
    ? input.ownerId.trim()
    : isUuid(ctx.userId)
    ? ctx.userId
    : null;

  const startDate = input.startDate || new Date().toISOString().slice(0, 10);
  const dueDate = input.dueDate || addBusinessDays(startDate, 10);
  const nowIso = new Date().toISOString();

  const { data: inserted, error } = await admin
    .from("projects")
    .insert({
      organization_id: ctx.organizationId,
      code,
      title,
      description: input.description || "",
      client_id: resolvedClientId,
      client_name: resolvedClientName,
      deal_id: safeDealId,
      source_lead_id: safeSourceLeadId,
      owner_id: safeOwnerId,
      created_by: ctx.userId,
      status,
      stage_id: stageId,
      column_id: columnId,
      project_type: input.projectType || "other",
      priority: input.priority || "medium",
      progress_mode: "auto",
      progress_percent: 0,
      contract_value_cents: contractValueCents,
      amount: Number((contractValueCents / 100).toFixed(2)),
      paid_amount: 0,
      payment_status: "pendente",
      start_date: startDate,
      due_date: dueDate,
      tags: Array.isArray(input.tags) ? input.tags : [],
      is_additional_phase: Boolean(input.isAdditionalPhase),
      waiting_client_since: status === "waiting_client" ? nowIso : null,
      completed_at: status === "completed" ? nowIso : null,
      notes: input.notes || "",
    })
    .select("*")
    .single();

  if (error || !inserted) {
    return {
      ok: false,
      status: error?.code === "23505" ? 409 : 500,
      error: error?.message || "Erro ao criar projeto.",
    };
  }

  await recordProjectHistory(admin, {
    organizationId: ctx.organizationId,
    projectId: inserted.id,
    fieldName: "created",
    oldValue: null,
    newValue: status,
    reason: input.dealId ? "Handoff de venda ganha" : "Criação manual",
    changedBy: ctx.userId,
  });

  return { ok: true, status: 201, project: mapProjectRow(inserted) };
}

export interface HandoffLeadInput {
  id?: string;
  externalId?: string;
  external_id?: string;
  title?: string;
  clientName?: string;
  client_name?: string;
  companyName?: string;
  company_name?: string;
  company?: string;
  contactName?: string;
  contact_name?: string;
  email?: string;
  phone?: string;
  value?: number | string;
  amount?: number | string;
  amount_cents?: number | string;
  amountCents?: number | string;
  total_cents?: number | string;
  totalCents?: number | string;
  contractValueCents?: number | string;
  source?: string;
  origin?: string;
  attributionChannel?: string;
  attribution_channel?: string;
  notes?: string;
  tags?: string[];
  ownerId?: string | null;
  ownerName?: string;
  clientId?: string | null;
}

async function upsertClientFromHandoffInDb(
  admin: any,
  ctx: { organizationId: string; userId: string | null },
  params: {
    existingClientId?: string | null;
    leadExternalId?: string | null;
    name: string;
    contactName: string;
    email: string;
    phone: string;
    origin: string;
    notes: string;
    tags: string[];
    ownerId: string | null;
    ownerName: string;
  }
): Promise<ClientItem | null> {
  const displayName = params.name.trim();
  if (!displayName && !params.email && !params.phone) {
    return null;
  }

  const nowIso = new Date().toISOString();
  const phoneCanonical = normalizePhoneCanonical(params.phone);
  const emailCanonical = normalizeEmailCanonical(params.email);
  const originChannel = normalizeOriginChannel(params.origin);

  let existingRow: any = null;

  // 1. Por client_id já vinculado no lead
  if (isUuid(params.existingClientId)) {
    const { data } = await admin
      .from("clients")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("id", params.existingClientId.trim())
      .is("deleted_at", null)
      .maybeSingle();
    if (data) existingRow = data;
  }

  // 2. Por telefone ou e-mail canônico
  if (!existingRow && (phoneCanonical || emailCanonical)) {
    const dup = await findDuplicateClientInDb(ctx.organizationId, {
      phoneCanonical,
      emailCanonical,
      documentCanonical: null,
    });
    if (dup?.client?.id) {
      const { data } = await admin
        .from("clients")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("id", dup.client.id)
        .is("deleted_at", null)
        .maybeSingle();
      if (data) existingRow = data;
    }
  }

  // 3. Por external_id do lead
  if (!existingRow && params.leadExternalId) {
    const { data } = await admin
      .from("clients")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("external_id", params.leadExternalId)
      .is("deleted_at", null)
      .maybeSingle();
    if (data) existingRow = data;
  }

  // 4. Por nome exato (case-insensitive)
  if (!existingRow && displayName) {
    const { data: byName } = await admin
      .from("clients")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .ilike("name", displayName)
      .limit(1)
      .maybeSingle();
    if (byName) {
      existingRow = byName;
    } else {
      const { data: byCrmName } = await admin
        .from("clients")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .is("deleted_at", null)
        .ilike("crm_name", displayName)
        .limit(1)
        .maybeSingle();
      if (byCrmName) existingRow = byCrmName;
    }
  }

  if (existingRow) {
    const mergedTags = Array.from(
      new Set([...(Array.isArray(existingRow.tags) ? existingRow.tags : []), ...params.tags])
    );
    const updateData: Record<string, any> = {
      status: "ativo",
      is_archived: false,
      last_interaction_at: nowIso,
      updated_at: nowIso,
    };
    if (!existingRow.name && displayName) updateData.name = displayName;
    if (!existingRow.crm_name && displayName) updateData.crm_name = displayName;
    if (!existingRow.contact_name && params.contactName) updateData.contact_name = params.contactName;
    if (!existingRow.email && params.email) {
      updateData.email = params.email;
      updateData.email_canonical = emailCanonical;
    }
    if (!existingRow.phone && params.phone) {
      updateData.phone = params.phone;
      updateData.phone_canonical = phoneCanonical;
    }
    if ((!existingRow.origin_channel || existingRow.origin_channel === "nao_informado") && originChannel !== "nao_informado") {
      updateData.origin_channel = originChannel;
    }
    if (!existingRow.external_id && params.leadExternalId) {
      updateData.external_id = params.leadExternalId;
    }
    if (!existingRow.notes && params.notes) {
      updateData.notes = params.notes;
    }
    if (mergedTags.length > 0) {
      updateData.tags = mergedTags;
    }

    const { data: updated, error } = await admin
      .from("clients")
      .update(updateData)
      .eq("organization_id", ctx.organizationId)
      .eq("id", existingRow.id)
      .select("*")
      .single();

    if (!error && updated) {
      await recordClientAuditInDb({
        organizationId: ctx.organizationId,
        clientId: updated.id,
        actorUserId: ctx.userId,
        action: "promoted_from_handoff",
        details: { previousStatus: existingRow.status, nextStatus: "ativo" },
      });
      return mapDbRowToClientItem(updated);
    }
    return mapDbRowToClientItem(existingRow);
  }

  const finalName = displayName || params.contactName || params.email || params.phone;
  const insertPayload: Record<string, any> = {
    organization_id: ctx.organizationId,
    external_id: params.leadExternalId || null,
    created_by: isUuid(ctx.userId) ? ctx.userId : null,
    name: finalName,
    crm_name: finalName,
    contact_name: params.contactName || finalName,
    email: params.email,
    email_canonical: emailCanonical,
    phone: params.phone,
    phone_canonical: phoneCanonical,
    document: "",
    document_canonical: null,
    origin_channel: originChannel,
    owner_id: isUuid(params.ownerId) ? params.ownerId : null,
    owner_name: params.ownerName,
    tags: params.tags,
    segment: "Outro",
    status: "ativo",
    is_archived: false,
    is_blocked: false,
    manual_billed: 0,
    notes: params.notes,
    last_interaction_at: nowIso,
    updated_at: nowIso,
  };

  const { data: inserted, error } = await admin
    .from("clients")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error || !inserted) {
    return null;
  }

  await recordClientAuditInDb({
    organizationId: ctx.organizationId,
    clientId: inserted.id,
    actorUserId: ctx.userId,
    action: "created_from_handoff",
    details: { name: finalName, originChannel },
  });

  return mapDbRowToClientItem(inserted);
}

/**
 * Handoff idempotente de um negócio ganho (crm_deals ou leads) para Projeto,
 * promovendo/criando automaticamente o cliente em public.clients (status 'ativo').
 */
export async function handoffDealToProjectInDb(
  rawUserId: string,
  input: {
    dealId?: string;
    leadId?: string;
    externalId?: string;
    external_id?: string;
    lead?: HandoffLeadInput;
    allowAdditionalPhase?: boolean;
    title?: string;
    clientName?: string;
    company?: string;
    email?: string;
    phone?: string;
    origin?: string;
    value?: number | string;
    amount?: number | string;
    amount_cents?: number | string;
    total_cents?: number | string;
    contractValueCents?: number | string;
    projectType?: ProjectType;
    dueDate?: string;
    notes?: string;
  }
): Promise<{
  ok: boolean;
  status: number;
  project?: ProjectDto;
  existingProject?: ProjectDto;
  client?: ClientItem | null;
  error?: string;
}> {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const leadPayload = input.lead;
  let title = (input.title || leadPayload?.title || "").trim();
  let ownerId: string | null = isUuid(leadPayload?.ownerId) ? leadPayload!.ownerId! : ctx.userId;
  const dealId: string | null = isUuid(input.dealId) ? input.dealId!.trim() : null;
  let dealRow: any = null;

  if (dealId) {
    const { data: deal } = await admin
      .from("crm_deals")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("id", dealId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!deal) {
      return { ok: false, status: 404, error: "Negócio não encontrado." };
    }
    if (deal.status !== "won") {
      return {
        ok: false,
        status: 400,
        error: "Apenas negócios marcados como ganhos (won) podem gerar handoff para Projetos.",
      };
    }

    dealRow = deal;
    title = title || deal.title;
    ownerId = deal.owner_id || ownerId;
  }

  const rawLeadKey = String(
    input.leadId ||
      input.externalId ||
      input.external_id ||
      leadPayload?.id ||
      leadPayload?.externalId ||
      leadPayload?.external_id ||
      dealRow?.lead_id ||
      ""
  ).trim();

  let leadRow: any = null;
  if (rawLeadKey) {
    const leadQuery = admin
      .from("leads")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null);

    const { data: foundLead } = isUuid(rawLeadKey)
      ? await leadQuery.eq("id", rawLeadKey).maybeSingle()
      : await leadQuery.eq("external_id", rawLeadKey).maybeSingle();

    if (foundLead) {
      leadRow = foundLead;
    }
  }

  const sourceLeadUuid: string | null = leadRow?.id || null;
  if (leadRow) {
    title = title || String(leadRow.title || "").trim();
    if (!ownerId && isUuid(leadRow.owner_id)) {
      ownerId = leadRow.owner_id;
    }
  }

  const contractValueCents = resolveContractValueCents(
    [
      input.total_cents,
      input.contractValueCents,
      input.amount_cents,
      leadPayload?.total_cents,
      leadPayload?.totalCents,
      leadPayload?.contractValueCents,
      leadPayload?.amount_cents,
      leadPayload?.amountCents,
      dealRow?.amount_cents,
      leadRow?.amount_cents,
    ],
    [
      input.value,
      input.amount,
      leadPayload?.value,
      leadPayload?.amount,
      leadRow?.value,
    ]
  );

  const clientDisplayName = String(
    leadPayload?.companyName ||
      leadPayload?.company_name ||
      leadPayload?.company ||
      input.company ||
      leadRow?.company_name ||
      leadPayload?.clientName ||
      leadPayload?.client_name ||
      input.clientName ||
      leadRow?.client_name ||
      title ||
      ""
  ).trim();

  const contactName = String(
    leadPayload?.clientName ||
      leadPayload?.client_name ||
      leadPayload?.contactName ||
      leadPayload?.contact_name ||
      input.clientName ||
      leadRow?.client_name ||
      clientDisplayName
  ).trim();

  const email = String(leadPayload?.email || input.email || leadRow?.email || "").trim();
  const phone = String(leadPayload?.phone || input.phone || leadRow?.phone || "").trim();
  const origin = String(
    leadPayload?.attributionChannel ||
      leadPayload?.attribution_channel ||
      leadPayload?.source ||
      leadPayload?.origin ||
      input.origin ||
      leadRow?.attribution_channel ||
      leadRow?.source ||
      "WhatsApp"
  ).trim();
  const notes = String(input.notes || leadPayload?.notes || leadRow?.notes || "").trim();
  const tags: string[] = Array.isArray(leadPayload?.tags)
    ? leadPayload!.tags!
    : Array.isArray(leadRow?.tags)
    ? leadRow.tags
    : [];
  const leadExternalId =
    leadRow?.external_id || (!isUuid(rawLeadKey) && rawLeadKey ? rawLeadKey : null);

  const promotedClient = await upsertClientFromHandoffInDb(admin, {
    organizationId: ctx.organizationId,
    userId: ctx.userId,
  }, {
    existingClientId: leadRow?.client_id || leadPayload?.clientId || null,
    leadExternalId,
    name: clientDisplayName,
    contactName,
    email,
    phone,
    origin,
    notes,
    tags,
    ownerId,
    ownerName: String(leadPayload?.ownerName || leadRow?.owner_name || "").trim(),
  });

  if (leadRow?.id && promotedClient?.id && leadRow.client_id !== promotedClient.id) {
    await admin
      .from("leads")
      .update({
        client_id: promotedClient.id,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", ctx.organizationId)
      .eq("id", leadRow.id);
  }

  title = title || clientDisplayName;
  if (!title) {
    return { ok: false, status: 400, error: "Não foi possível determinar o título do projeto." };
  }

  const projectResult = await createProjectInDb(rawUserId, {
    title,
    clientId: promotedClient?.id || null,
    clientName: promotedClient?.crmName || promotedClient?.name || clientDisplayName,
    dealId,
    sourceLeadId: sourceLeadUuid,
    ownerId,
    projectType: input.projectType || "other",
    contractValueCents,
    dueDate: input.dueDate,
    tags,
    notes,
    isAdditionalPhase: Boolean(input.allowAdditionalPhase),
  });

  return {
    ...projectResult,
    client: promotedClient,
  };
}

export async function listProjectsBasicInDb(rawUserId: string) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { projects: [], total: 0 };
  }

  const { data, error } = await admin
    .from("projects")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    return { projects: [], total: 0, error: error.message };
  }

  const rows = data || [];
  return {
    projects: rows.map((r: any) => mapProjectRow(r)),
    total: rows.length,
  };
}

export async function getProjectDetailInDb(rawUserId: string, projectId: string) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const { data: projectRow } = await admin
    .from("projects")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .eq("id", projectId)
    .maybeSingle();

  if (!projectRow) {
    return { ok: false, status: 404, error: "Projeto não encontrado." };
  }

  const [milestonesRes, tasksRes, deliverablesRes, linksRes, attachmentsRes, billingRes, notesRes, historyRes] =
    await Promise.all([
      admin
        .from("project_milestones")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("position", { ascending: true }),
      admin
        .from("project_tasks")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("position", { ascending: true }),
      admin
        .from("project_deliverables")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("sort_order", { ascending: true }),
      admin
        .from("project_links")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      admin
        .from("project_attachments")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      admin
        .from("project_billing_items")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("due_date", { ascending: true }),
      admin
        .from("project_notes")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      admin
        .from("project_status_history")
        .select("*")
        .eq("organization_id", ctx.organizationId)
        .eq("project_id", projectId)
        .order("changed_at", { ascending: false })
        .limit(100),
    ]);

  return {
    ok: true,
    status: 200,
    project: mapProjectRow(projectRow),
    milestones: milestonesRes.data || [],
    tasks: tasksRes.data || [],
    deliverables: deliverablesRes.data || [],
    links: linksRes.data || [],
    attachments: attachmentsRes.data || [],
    billingItems: billingRes.data || [],
    notes: notesRes.data || [],
    history: historyRes.data || [],
  };
}

export async function updateProjectInDb(
  rawUserId: string,
  projectId: string,
  patch: {
    title?: string;
    description?: string;
    clientId?: string | null;
    clientName?: string;
    ownerId?: string | null;
    status?: ProjectStatus;
    stageId?: string;
    priority?: ProjectPriority;
    progressMode?: "auto" | "manual";
    progressPercent?: number;
    dueDate?: string | null;
    startDate?: string | null;
    tags?: string[];
    notes?: string;
    archived?: boolean;
    reason?: string;
    contractValueCents?: number;
    total_cents?: number;
    totalCents?: number;
    amount_cents?: number;
    amountCents?: number;
    amount?: number;
    value?: number;
    paidAmount?: number;
    paid_amount?: number;
    paymentStatus?: "pago" | "pendente" | "parcelado";
    payment_status?: "pago" | "pendente" | "parcelado";
    projectType?: ProjectType;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const { data: current } = await admin
    .from("projects")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!current) {
    return { ok: false, status: 404, error: "Projeto não encontrado." };
  }

  const prevStatus: ProjectStatus = isValidProjectStatus(current.status)
    ? current.status
    : stageIdToStatus(current.column_id || "iniciacao");

  let nextStatus: ProjectStatus = prevStatus;
  if (patch.status) {
    const check = validateStatusTransition(prevStatus, patch.status);
    if (!check.valid) {
      return { ok: false, status: 400, error: check.error };
    }
    nextStatus = patch.status;
  } else if (patch.stageId && !patch.status) {
    nextStatus = stageIdToStatus(patch.stageId);
  }

  const nextStageId = patch.stageId || (patch.status ? statusToStageId(nextStatus) : current.stage_id);
  const nextColumnId = ["iniciacao", "desenvolvimento", "aguardando", "finalizado"].includes(nextStageId)
    ? nextStageId
    : statusToStageId(nextStatus);

  const nowIso = new Date().toISOString();
  const timers = computeWaitingClientTimers({
    prevStatus,
    nextStatus,
    prevWaitingSince: current.waiting_client_since,
    prevTotalSeconds: current.waiting_client_total_seconds || 0,
  });

  const updatePayload: Record<string, any> = {
    updated_at: nowIso,
    status: nextStatus,
    stage_id: nextStageId,
    column_id: nextColumnId,
    waiting_client_since: timers.waitingClientSince,
    waiting_client_total_seconds: timers.waitingClientTotalSeconds,
  };

  if (patch.title !== undefined) updatePayload.title = patch.title.trim();
  if (patch.description !== undefined) updatePayload.description = patch.description;
  if (patch.clientId !== undefined) updatePayload.client_id = patch.clientId;
  if (patch.clientName !== undefined) updatePayload.client_name = patch.clientName;
  if (patch.ownerId !== undefined) updatePayload.owner_id = patch.ownerId;
  if (patch.priority !== undefined) updatePayload.priority = patch.priority;
  if (patch.progressMode !== undefined) updatePayload.progress_mode = patch.progressMode;
  if (patch.progressPercent !== undefined && (patch.progressMode || current.progress_mode) === "manual") {
    updatePayload.progress_percent = Math.max(0, Math.min(100, Math.round(patch.progressPercent)));
  }
  if (patch.startDate !== undefined) updatePayload.start_date = patch.startDate;
  if (patch.dueDate !== undefined) updatePayload.due_date = patch.dueDate;
  if (patch.tags !== undefined) updatePayload.tags = patch.tags;
  if (patch.notes !== undefined) updatePayload.notes = patch.notes;
  if (patch.projectType !== undefined) updatePayload.project_type = patch.projectType;

  const hasMoneyPatch =
    patch.contractValueCents !== undefined ||
    patch.total_cents !== undefined ||
    patch.totalCents !== undefined ||
    patch.amount_cents !== undefined ||
    patch.amountCents !== undefined ||
    patch.amount !== undefined ||
    patch.value !== undefined;

  if (hasMoneyPatch) {
    const nextCents = resolveContractValueCents(
      [
        patch.contractValueCents,
        patch.total_cents,
        patch.totalCents,
        patch.amount_cents,
        patch.amountCents,
      ],
      [patch.amount, patch.value]
    );
    updatePayload.contract_value_cents = nextCents;
    updatePayload.amount = Number((nextCents / 100).toFixed(2));
  }

  const nextPaid = patch.paidAmount ?? patch.paid_amount;
  if (nextPaid !== undefined) {
    const parsedPaid = parseMoneyNumber(nextPaid);
    if (parsedPaid !== null && parsedPaid >= 0) {
      updatePayload.paid_amount = Number(parsedPaid.toFixed(2));
    }
  }

  const nextPaymentStatus = patch.paymentStatus ?? patch.payment_status;
  if (nextPaymentStatus !== undefined) {
    updatePayload.payment_status = nextPaymentStatus;
  }

  if (nextStatus === "paused" && prevStatus !== "paused") {
    updatePayload.paused_at = nowIso;
  } else if (nextStatus !== "paused") {
    updatePayload.paused_at = null;
  }

  if (nextStatus === "completed" && prevStatus !== "completed") {
    updatePayload.completed_at = nowIso;
  } else if (nextStatus !== "completed") {
    updatePayload.completed_at = null;
  }

  if (patch.archived !== undefined) {
    updatePayload.archived_at = patch.archived ? nowIso : null;
  }

  const { data: updated, error } = await admin
    .from("projects")
    .update(updatePayload)
    .eq("organization_id", ctx.organizationId)
    .eq("id", projectId)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false, status: 500, error: error?.message || "Erro ao atualizar projeto." };
  }

  // Registrar histórico imutável das mudanças auditáveis
  if (prevStatus !== nextStatus) {
    await recordProjectHistory(admin, {
      organizationId: ctx.organizationId,
      projectId,
      fieldName: "status",
      oldValue: prevStatus,
      newValue: nextStatus,
      reason: patch.reason,
      changedBy: ctx.userId,
    });
  }
  if (current.stage_id !== nextStageId) {
    await recordProjectHistory(admin, {
      organizationId: ctx.organizationId,
      projectId,
      fieldName: "stage_id",
      oldValue: current.stage_id,
      newValue: nextStageId,
      reason: patch.reason,
      changedBy: ctx.userId,
    });
  }
  if (patch.ownerId !== undefined && current.owner_id !== patch.ownerId) {
    await recordProjectHistory(admin, {
      organizationId: ctx.organizationId,
      projectId,
      fieldName: "owner_id",
      oldValue: current.owner_id || null,
      newValue: patch.ownerId || null,
      reason: patch.reason,
      changedBy: ctx.userId,
    });
  }
  if (patch.dueDate !== undefined && current.due_date !== patch.dueDate) {
    await recordProjectHistory(admin, {
      organizationId: ctx.organizationId,
      projectId,
      fieldName: "due_date",
      oldValue: current.due_date || null,
      newValue: patch.dueDate || null,
      reason: patch.reason,
      changedBy: ctx.userId,
    });
  }
  if (patch.archived !== undefined && Boolean(current.archived_at) !== patch.archived) {
    await recordProjectHistory(admin, {
      organizationId: ctx.organizationId,
      projectId,
      fieldName: "archived_at",
      oldValue: current.archived_at || null,
      newValue: updatePayload.archived_at || null,
      reason: patch.reason,
      changedBy: ctx.userId,
    });
  }

  return { ok: true, status: 200, project: mapProjectRow(updated) };
}

export async function softDeleteProjectInDb(
  rawUserId: string,
  projectId: string,
  options?: { organizationId?: string; permanent?: boolean }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const orgId = options?.organizationId || ctx.organizationId;
  const admin = createSupabaseAdminClient();
  if (!admin || !orgId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  if (options?.permanent) {
    const { data, error } = await admin
      .from("projects")
      .delete()
      .eq("organization_id", orgId)
      .eq("id", projectId)
      .not("deleted_at", "is", null)
      .select("id")
      .maybeSingle();

    if (error) {
      return { ok: false, status: 500, error: error.message };
    }
    if (!data) {
      return { ok: false, status: 404, error: "Projeto não encontrado na Lixeira." };
    }
    return { ok: true, status: 200 };
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from("projects")
    .update({
      deleted_at: nowIso,
      deleted_by: ctx.userId || rawUserId,
      updated_at: nowIso,
    })
    .eq("organization_id", orgId)
    .eq("id", projectId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, error: error.message };
  }
  if (!data) {
    return { ok: false, status: 404, error: "Projeto não encontrado ou já excluído." };
  }

  await recordProjectHistory(admin, {
    organizationId: orgId,
    projectId,
    fieldName: "deleted_at",
    oldValue: null,
    newValue: nowIso,
    reason: "Movido para Lixeira",
    changedBy: ctx.userId || rawUserId,
  });

  return { ok: true, status: 200 };
}
