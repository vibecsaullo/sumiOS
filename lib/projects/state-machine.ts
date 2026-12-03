export type ProjectStatus =
  | "onboarding"
  | "in_progress"
  | "waiting_client"
  | "in_review"
  | "paused"
  | "completed"
  | "cancelled";

export type ProjectPriority = "low" | "medium" | "high" | "urgent";

export type ProjectHealthStatus =
  | "completed"
  | "waiting_client"
  | "overdue"
  | "at_risk"
  | "on_track";

export type ProjectStageId =
  | "iniciacao"
  | "desenvolvimento"
  | "aguardando"
  | "finalizado";

export type ProjectType = "design" | "dev" | "branding" | "other";

export const VALID_PROJECT_STATUSES: ProjectStatus[] = [
  "onboarding",
  "in_progress",
  "waiting_client",
  "in_review",
  "paused",
  "completed",
  "cancelled",
];

export const VALID_PROJECT_PRIORITIES: ProjectPriority[] = [
  "low",
  "medium",
  "high",
  "urgent",
];

/**
 * Máquina de estados controlada para projetos.
 * Permite reabertura controlada de completed/cancelled para in_progress/onboarding,
 * mas impede transições inválidas ou desconhecidas.
 */
const ALLOWED_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  onboarding: ["in_progress", "waiting_client", "in_review", "paused", "completed", "cancelled"],
  in_progress: ["onboarding", "waiting_client", "in_review", "paused", "completed", "cancelled"],
  waiting_client: ["onboarding", "in_progress", "in_review", "paused", "completed", "cancelled"],
  in_review: ["in_progress", "waiting_client", "paused", "completed", "cancelled"],
  paused: ["onboarding", "in_progress", "waiting_client", "in_review", "completed", "cancelled"],
  completed: ["in_progress", "in_review"],
  cancelled: ["onboarding", "in_progress"],
};

export function isValidProjectStatus(value: string): value is ProjectStatus {
  return VALID_PROJECT_STATUSES.includes(value as ProjectStatus);
}

export function validateStatusTransition(
  from: ProjectStatus,
  to: ProjectStatus
): { valid: boolean; error?: string } {
  if (!isValidProjectStatus(to)) {
    return { valid: false, error: `Status inválido: ${to}` };
  }
  if (from === to) return { valid: true };
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    return {
      valid: false,
      error: `Transição de "${from}" para "${to}" não é permitida.`,
    };
  }
  return { valid: true };
}

export function statusToStageId(status: ProjectStatus): ProjectStageId {
  switch (status) {
    case "onboarding":
      return "iniciacao";
    case "waiting_client":
      return "aguardando";
    case "completed":
      return "finalizado";
    case "in_progress":
    case "in_review":
    case "paused":
    case "cancelled":
    default:
      return "desenvolvimento";
  }
}

export function stageIdToStatus(stageId: string): ProjectStatus {
  switch (stageId) {
    case "iniciacao":
      return "onboarding";
    case "aguardando":
      return "waiting_client";
    case "finalizado":
      return "completed";
    case "desenvolvimento":
    default:
      return "in_progress";
  }
}

export function computeAutoProgress(
  tasks: Array<{ status: string; deleted_at?: string | null }>
): number {
  const active = tasks.filter(
    (t) => !t.deleted_at && t.status !== "cancelled"
  );
  if (active.length === 0) return 0;
  const doneCount = active.filter((t) => t.status === "done").length;
  const pct = Math.round((doneCount / active.length) * 100);
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, pct));
}

export function computeWaitingClientTimers(params: {
  prevStatus: ProjectStatus;
  nextStatus: ProjectStatus;
  prevWaitingSince: string | null;
  prevTotalSeconds: number;
  now?: Date;
}): {
  waitingClientSince: string | null;
  waitingClientTotalSeconds: number;
} {
  const now = params.now || new Date();
  const nowIso = now.toISOString();
  let total = Math.max(0, Math.floor(Number(params.prevTotalSeconds) || 0));

  // Saindo de waiting_client -> acumula tempo decorrido
  if (params.prevStatus === "waiting_client" && params.nextStatus !== "waiting_client") {
    if (params.prevWaitingSince) {
      const startMs = new Date(params.prevWaitingSince).getTime();
      if (Number.isFinite(startMs)) {
        const diffSec = Math.max(0, Math.floor((now.getTime() - startMs) / 1000));
        total += diffSec;
      }
    }
    return { waitingClientSince: null, waitingClientTotalSeconds: total };
  }

  // Entrando em waiting_client -> inicia cronômetro
  if (params.prevStatus !== "waiting_client" && params.nextStatus === "waiting_client") {
    return { waitingClientSince: nowIso, waitingClientTotalSeconds: total };
  }

  // Permanece no mesmo estado
  return {
    waitingClientSince:
      params.nextStatus === "waiting_client" ? params.prevWaitingSince || nowIso : null,
    waitingClientTotalSeconds: total,
  };
}

export function computeProjectHealth(params: {
  status: ProjectStatus;
  dueDate: string | null;
  progressPercent: number;
  overdueCriticalTasksCount?: number;
  now?: Date;
}): ProjectHealthStatus {
  if (params.status === "completed") return "completed";
  if (params.status === "waiting_client") return "waiting_client";

  const now = params.now || new Date();
  const todayStr = now.toISOString().slice(0, 10);

  if (params.status !== "paused" && params.status !== "cancelled" && params.dueDate) {
    if (params.dueDate < todayStr) {
      return "overdue";
    }
    const dueMs = new Date(`${params.dueDate}T23:59:59Z`).getTime();
    const daysLeft = Math.ceil((dueMs - now.getTime()) / (1000 * 60 * 60 * 24));
    if (daysLeft <= 3 && params.progressPercent < 70) {
      return "at_risk";
    }
  }

  if ((params.overdueCriticalTasksCount || 0) > 0) {
    return "at_risk";
  }

  return "on_track";
}

/**
 * Soma N dias úteis (segunda a sexta) a partir de uma data YYYY-MM-DD em UTC.
 */
export function addBusinessDays(startDateStr: string, businessDays: number): string {
  const base = startDateStr ? new Date(`${startDateStr.slice(0, 10)}T12:00:00Z`) : new Date();
  const days = Math.max(0, Math.floor(businessDays));
  let added = 0;
  const cursor = new Date(base.getTime());
  while (added < days) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      added += 1;
    }
  }
  return cursor.toISOString().slice(0, 10);
}
