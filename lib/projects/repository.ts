import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";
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

export function mapProjectRow(row: any, ownerName = "", overdueCriticalTasks = 0): ProjectDto {
  const status: ProjectStatus = isValidProjectStatus(row.status)
    ? row.status
    : stageIdToStatus(row.column_id || "iniciacao");
  const progressPercent = Math.max(0, Math.min(100, Math.round(Number(row.progress_percent || 0))));
  const contractValueCents = Number(
    row.contract_value_cents ?? Math.round(Number(row.amount || 0) * 100)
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
    amount?: number;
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

  const contractValueCents =
    typeof input.contractValueCents === "number"
      ? Math.max(0, Math.round(input.contractValueCents))
      : Math.max(0, Math.round(Number(input.amount || 0) * 100));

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
      deal_id: input.dealId || null,
      source_lead_id: input.sourceLeadId || null,
      owner_id: input.ownerId || ctx.userId || null,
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

/**
 * Handoff idempotente de um negócio ganho (crm_deals ou leads) para Projeto.
 */
export async function handoffDealToProjectInDb(
  rawUserId: string,
  input: {
    dealId?: string;
    leadId?: string;
    allowAdditionalPhase?: boolean;
    title?: string;
    projectType?: ProjectType;
    dueDate?: string;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  let title = input.title?.trim() || "";
  let clientId: string | null = null;
  let clientName = "";
  let ownerId: string | null = ctx.userId;
  let contractValueCents = 0;
  let tags: string[] = [];
  let sourceLeadId: string | null = input.leadId || null;
  const dealId: string | null = input.dealId || null;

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

    title = title || deal.title;
    contractValueCents = Number(deal.amount_cents || 0);
    ownerId = deal.owner_id || ownerId;
    sourceLeadId = sourceLeadId || deal.lead_id || null;
  }

  if (sourceLeadId) {
    const { data: lead } = await admin
      .from("leads")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("id", sourceLeadId)
      .maybeSingle();

    if (lead) {
      title = title || lead.title;
      clientName = lead.client_name || "";
      if (!contractValueCents && lead.value) {
        contractValueCents = Math.round(Number(lead.value) * 100);
      }
      if (Array.isArray(lead.tags)) {
        tags = lead.tags;
      }

      // Tentar localizar cliente correspondente em public.clients
      if (clientName) {
        const { data: matchedClient } = await admin
          .from("clients")
          .select("id, crm_name, name")
          .eq("organization_id", ctx.organizationId)
          .is("deleted_at", null)
          .ilike("name", clientName)
          .limit(1)
          .maybeSingle();
        if (matchedClient) {
          clientId = matchedClient.id;
          clientName = matchedClient.crm_name || matchedClient.name || clientName;
        }
      }
    }
  }

  if (!title) {
    return { ok: false, status: 400, error: "Não foi possível determinar o título do projeto." };
  }

  return createProjectInDb(rawUserId, {
    title,
    clientId,
    clientName,
    dealId,
    sourceLeadId,
    ownerId,
    projectType: input.projectType || "other",
    contractValueCents,
    dueDate: input.dueDate,
    tags,
    isAdditionalPhase: Boolean(input.allowAdditionalPhase),
  });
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

export async function softDeleteProjectInDb(rawUserId: string, projectId: string) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from("projects")
    .update({
      deleted_at: nowIso,
      deleted_by: ctx.userId,
      updated_at: nowIso,
    })
    .eq("organization_id", ctx.organizationId)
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
    organizationId: ctx.organizationId,
    projectId,
    fieldName: "deleted_at",
    oldValue: null,
    newValue: nowIso,
    reason: "Movido para Lixeira",
    changedBy: ctx.userId,
  });

  return { ok: true, status: 200 };
}
