import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";
import { mapProjectRow, ProjectDto } from "./repository";
import {
  computeWaitingClientTimers,
  isValidProjectStatus,
  ProjectPriority,
  ProjectStatus,
  stageIdToStatus,
  statusToStageId,
  VALID_PROJECT_PRIORITIES,
} from "./state-machine";

export interface ProjectQueryParams {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: string;
  stageId?: string;
  health?: string;
  ownerId?: string;
  clientId?: string;
  priority?: string;
  tags?: string[];
  periodFrom?: string;
  periodTo?: string;
  includeArchived?: boolean;
  trash?: boolean;
  sortBy?: "due_date" | "created_at" | "updated_at" | "title" | "contract_value_cents" | "progress_percent";
  sortDir?: "asc" | "desc";
  allMatchingIdsOnly?: boolean;
}

export async function queryProjectsServerSideInDb(
  rawUserId: string,
  params: ProjectQueryParams = {}
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return {
      projects: [] as ProjectDto[],
      totalActive: 0,
      filteredTotal: 0,
      page: 1,
      pageSize: 25,
      metrics: {
        activeCount: 0,
        completedThisMonth: 0,
        onTimeRate: 100,
        avgDeliveryDays: 0,
        avgWaitingClientHours: 0,
      },
    };
  }

  let query = admin
    .from("projects")
    .select("*")
    .eq("organization_id", ctx.organizationId);

  if (params.trash) {
    query = query.not("deleted_at", "is", null);
  } else {
    query = query.is("deleted_at", null);
    if (!params.includeArchived) {
      query = query.is("archived_at", null);
    }
  }

  if (params.status && params.status !== "todos" && params.status !== "all") {
    query = query.eq("status", params.status);
  }
  if (params.stageId && params.stageId !== "todos" && params.stageId !== "all") {
    query = query.eq("stage_id", params.stageId);
  }
  if (params.ownerId && params.ownerId !== "todos" && params.ownerId !== "all") {
    if (params.ownerId === "unassigned") query = query.is("owner_id", null);
    else query = query.eq("owner_id", params.ownerId);
  }
  if (params.clientId) {
    query = query.eq("client_id", params.clientId);
  }
  if (params.priority && params.priority !== "todos" && params.priority !== "all") {
    query = query.eq("priority", params.priority);
  }
  if (params.periodFrom) {
    query = query.gte("due_date", params.periodFrom);
  }
  if (params.periodTo) {
    query = query.lte("due_date", params.periodTo);
  }

  const sortCol = params.sortBy || "created_at";
  const ascending = params.sortDir === "asc";
  query = query.order(sortCol, { ascending, nullsFirst: false });

  const { data: rows, error } = await query;
  if (error) {
    return {
      projects: [] as ProjectDto[],
      totalActive: 0,
      filteredTotal: 0,
      page: 1,
      pageSize: 25,
      error: error.message,
      metrics: {
        activeCount: 0,
        completedThisMonth: 0,
        onTimeRate: 100,
        avgDeliveryDays: 0,
        avgWaitingClientHours: 0,
      },
    };
  }

  let mapped = (rows || []).map((r: any) => mapProjectRow(r));

  // Filtro textual em código/título/cliente/descrição/tags
  if (params.q && params.q.trim()) {
    const qLower = params.q.trim().toLowerCase();
    mapped = mapped.filter(
      (p: ProjectDto) =>
        p.title.toLowerCase().includes(qLower) ||
        (p.code || "").toLowerCase().includes(qLower) ||
        p.clientName.toLowerCase().includes(qLower) ||
        p.description.toLowerCase().includes(qLower) ||
        p.tags.some((t: string) => t.toLowerCase().includes(qLower))
    );
  }

  // Filtro por tags
  if (params.tags && params.tags.length > 0) {
    const wanted = params.tags.map((t) => t.toLowerCase());
    mapped = mapped.filter((p: ProjectDto) =>
      wanted.some((w) => p.tags.map((t: string) => t.toLowerCase()).includes(w))
    );
  }

  // Filtro por Saúde / Prazo (calculado deterministicamente)
  if (params.health && params.health !== "todos" && params.health !== "all") {
    mapped = mapped.filter((p: ProjectDto) => p.healthStatus === params.health);
  }

  const filteredTotal = mapped.length;
  if (params.allMatchingIdsOnly) {
    return {
      projects: [],
      matchingIds: mapped.map((p: ProjectDto) => p.id),
      filteredTotal,
    };
  }

  // Métricas operacionais limpas para consumo e Relatórios futuros
  const monthStart = new Date().toISOString().slice(0, 7); // YYYY-MM
  const activeCount = mapped.filter(
    (p: ProjectDto) => p.status !== "completed" && p.status !== "cancelled"
  ).length;
  const completedList = mapped.filter((p: ProjectDto) => p.status === "completed");
  const completedThisMonth = completedList.filter(
    (p: ProjectDto) => (p.completedAt || p.updatedAt || "").slice(0, 7) === monthStart
  ).length;

  const completedWithDue = completedList.filter((p: ProjectDto) => p.dueDate && p.completedAt);
  const onTimeCount = completedWithDue.filter(
    (p: ProjectDto) => p.completedAt!.slice(0, 10) <= p.dueDate!
  ).length;
  const onTimeRate =
    completedWithDue.length > 0
      ? Math.round((onTimeCount / completedWithDue.length) * 100)
      : 100;

  const avgDeliveryDays =
    completedList.length > 0
      ? Math.round(
          completedList.reduce((acc: number, p: ProjectDto) => {
            const start = new Date(p.startDate || p.createdAt).getTime();
            const end = new Date(p.completedAt || p.updatedAt).getTime();
            return acc + Math.max(0, (end - start) / (1000 * 60 * 60 * 24));
          }, 0) / completedList.length
        )
      : 0;

  const avgWaitingClientHours =
    mapped.length > 0
      ? Number(
          (
            mapped.reduce((acc: number, p: ProjectDto) => acc + p.waitingClientTotalSeconds, 0) /
            mapped.length /
            3600
          ).toFixed(1)
        )
      : 0;

  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize || 25)));
  const startIdx = (page - 1) * pageSize;
  const paginated = mapped.slice(startIdx, startIdx + pageSize);

  return {
    projects: paginated,
    totalActive: mapped.length,
    filteredTotal,
    page,
    pageSize,
    metrics: {
      activeCount,
      completedThisMonth,
      onTimeRate,
      avgDeliveryDays,
      avgWaitingClientHours,
    },
  };
}

export type BulkProjectAction =
  | { type: "move_stage"; stageId: string; status?: ProjectStatus }
  | { type: "set_status"; status: ProjectStatus; reason?: string }
  | { type: "set_owner"; ownerId: string | null }
  | { type: "set_priority"; priority: ProjectPriority }
  | { type: "add_tags"; tags: string[] }
  | { type: "remove_tags"; tags: string[] }
  | { type: "archive" }
  | { type: "unarchive" }
  | { type: "soft_delete" }
  | { type: "restore" };

export async function bulkProjectsActionInDb(
  rawUserId: string,
  projectIds: string[],
  action: BulkProjectAction
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const ids = Array.from(new Set(projectIds.filter(Boolean)));
  if (ids.length === 0) {
    return { ok: false, status: 400, error: "Nenhum projeto selecionado." };
  }

  const nowIso = new Date().toISOString();

  if (action.type === "restore") {
    const { data, error } = await admin
      .from("projects")
      .update({ deleted_at: null, deleted_by: null, updated_at: nowIso })
      .eq("organization_id", ctx.organizationId)
      .in("id", ids)
      .select("id");
    if (error) return { ok: false, status: 500, error: error.message };
    return { ok: true, status: 200, affectedCount: (data || []).length };
  }

  const { data: targets } = await admin
    .from("projects")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .in("id", ids)
    .is("deleted_at", null);

  const rows = targets || [];
  if (rows.length === 0) {
    return { ok: false, status: 404, error: "Nenhum projeto ativo encontrado." };
  }

  if (action.type === "soft_delete") {
    const { count: tasksCount } = await admin
      .from("project_tasks")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .in("project_id", ids)
      .is("deleted_at", null);

    const { data: deletedRows, error: delErr } = await admin
      .from("projects")
      .update({ deleted_at: nowIso, deleted_by: ctx.userId, updated_at: nowIso })
      .eq("organization_id", ctx.organizationId)
      .in("id", ids)
      .select("id");

    if (delErr) {
      return { ok: false, status: 500, error: delErr.message };
    }
    if (!deletedRows || deletedRows.length === 0) {
      return { ok: false, status: 404, error: "Nenhum projeto foi excluído no banco." };
    }

    const historyRows = rows.map((r: any) => ({
      organization_id: ctx.organizationId,
      project_id: r.id,
      field_name: "deleted_at",
      old_value: null,
      new_value: nowIso,
      reason: "Exclusão em massa para Lixeira",
      changed_by: ctx.userId,
    }));
    await admin.from("project_status_history").insert(historyRows);

    return {
      ok: true,
      status: 200,
      affectedCount: rows.length,
      affectedTasksCount: tasksCount || 0,
    };
  }

  let updatedCount = 0;
  for (const row of rows) {
    const patch: Record<string, any> = { updated_at: nowIso };
    const prevStatus: ProjectStatus = isValidProjectStatus(row.status)
      ? row.status
      : stageIdToStatus(row.column_id || "iniciacao");

    if (action.type === "move_stage" || action.type === "set_status") {
      const nextStatus: ProjectStatus =
        action.type === "set_status"
          ? action.status
          : action.status || stageIdToStatus(action.stageId);
      const nextStage =
        action.type === "move_stage" ? action.stageId : statusToStageId(nextStatus);
      const nextCol = ["iniciacao", "desenvolvimento", "aguardando", "finalizado"].includes(
        nextStage
      )
        ? nextStage
        : statusToStageId(nextStatus);

      const timers = computeWaitingClientTimers({
        prevStatus,
        nextStatus,
        prevWaitingSince: row.waiting_client_since,
        prevTotalSeconds: row.waiting_client_total_seconds || 0,
      });

      patch.status = nextStatus;
      patch.stage_id = nextStage;
      patch.column_id = nextCol;
      patch.waiting_client_since = timers.waitingClientSince;
      patch.waiting_client_total_seconds = timers.waitingClientTotalSeconds;
      if (nextStatus === "completed") patch.completed_at = nowIso;
      if (nextStatus === "paused") patch.paused_at = nowIso;

      if (prevStatus !== nextStatus) {
        await admin.from("project_status_history").insert({
          organization_id: ctx.organizationId,
          project_id: row.id,
          field_name: "status",
          old_value: prevStatus,
          new_value: nextStatus,
          reason: action.type === "set_status" ? action.reason || "Ação em massa" : "Movido em massa",
          changed_by: ctx.userId,
        });
      }
    } else if (action.type === "set_owner") {
      patch.owner_id = action.ownerId;
      await admin.from("project_status_history").insert({
        organization_id: ctx.organizationId,
        project_id: row.id,
        field_name: "owner_id",
        old_value: row.owner_id || null,
        new_value: action.ownerId || null,
        reason: "Ação em massa",
        changed_by: ctx.userId,
      });
    } else if (action.type === "set_priority") {
      if (!VALID_PROJECT_PRIORITIES.includes(action.priority)) continue;
      patch.priority = action.priority;
    } else if (action.type === "add_tags") {
      const currentTags: string[] = Array.isArray(row.tags) ? row.tags : [];
      patch.tags = Array.from(new Set([...currentTags, ...action.tags]));
    } else if (action.type === "remove_tags") {
      const currentTags: string[] = Array.isArray(row.tags) ? row.tags : [];
      const removeSet = new Set(action.tags.map((t) => t.toLowerCase()));
      patch.tags = currentTags.filter((t) => !removeSet.has(t.toLowerCase()));
    } else if (action.type === "archive") {
      patch.archived_at = nowIso;
    } else if (action.type === "unarchive") {
      patch.archived_at = null;
    }

    const { error } = await admin
      .from("projects")
      .update(patch)
      .eq("organization_id", ctx.organizationId)
      .eq("id", row.id);
    if (!error) updatedCount += 1;
  }

  return { ok: true, status: 200, affectedCount: updatedCount };
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? "").replace(/\r?\n/g, " ");
  if (s.includes(";") || s.includes('"')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function exportProjectsCsvInDb(
  rawUserId: string,
  params: ProjectQueryParams & { selectedIds?: string[] }
) {
  const result = await queryProjectsServerSideInDb(rawUserId, {
    ...params,
    page: 1,
    pageSize: 5000,
  });

  let rows = result.projects;
  if (params.selectedIds && params.selectedIds.length > 0) {
    const idSet = new Set(params.selectedIds);
    rows = rows.filter((p) => idSet.has(p.id));
  }

  const header = [
    "Código",
    "Projeto",
    "Cliente",
    "Status",
    "Etapa",
    "Saúde",
    "Prioridade",
    "Progresso (%)",
    "Valor (R$)",
    "Início",
    "Prazo",
    "Tags",
  ];

  const lines = [header.join(";")];
  for (const p of rows) {
    lines.push(
      [
        escapeCsvCell(p.code || ""),
        escapeCsvCell(p.title),
        escapeCsvCell(p.clientName),
        escapeCsvCell(p.status),
        escapeCsvCell(p.stageId),
        escapeCsvCell(p.healthStatus),
        escapeCsvCell(p.priority),
        escapeCsvCell(p.progressPercent),
        escapeCsvCell(p.amount.toFixed(2).replace(".", ",")),
        escapeCsvCell(p.startDate || ""),
        escapeCsvCell(p.dueDate || ""),
        escapeCsvCell(p.tags.join(", ")),
      ].join(";")
    );
  }

  return "\uFEFF" + lines.join("\r\n");
}
