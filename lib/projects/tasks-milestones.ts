import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";
import { computeAutoProgress } from "./state-machine";

export type TaskStatus = "todo" | "in_progress" | "waiting_client" | "done" | "cancelled";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export async function recalculateProjectAndMilestones(
  admin: any,
  organizationId: string,
  projectId: string
) {
  const [{ data: project }, { data: tasks }, { data: milestones }] = await Promise.all([
    admin
      .from("projects")
      .select("id, progress_mode, progress_percent")
      .eq("organization_id", organizationId)
      .eq("id", projectId)
      .maybeSingle(),
    admin
      .from("project_tasks")
      .select("id, milestone_id, status, deleted_at")
      .eq("organization_id", organizationId)
      .eq("project_id", projectId)
      .is("deleted_at", null),
    admin
      .from("project_milestones")
      .select("id, status, completed_at")
      .eq("organization_id", organizationId)
      .eq("project_id", projectId)
      .is("deleted_at", null),
  ]);

  if (!project) return;

  const taskList = tasks || [];
  const nowIso = new Date().toISOString();

  // Atualizar progresso automático do projeto se progress_mode === 'auto'
  if (project.progress_mode !== "manual") {
    const nextProgress = computeAutoProgress(taskList);
    if (nextProgress !== project.progress_percent) {
      await admin
        .from("projects")
        .update({ progress_percent: nextProgress, updated_at: nowIso })
        .eq("organization_id", organizationId)
        .eq("id", projectId);
    }
  }

  // Derivar status de cada marco com base nas suas tarefas vinculadas
  for (const ms of milestones || []) {
    const msTasks = taskList.filter(
      (t: any) => t.milestone_id === ms.id && t.status !== "cancelled"
    );
    if (msTasks.length === 0) continue;

    const allDone = msTasks.every((t: any) => t.status === "done");
    const anyStarted = msTasks.some(
      (t: any) => t.status === "done" || t.status === "in_progress" || t.status === "waiting_client"
    );

    const nextStatus = allDone ? "completed" : anyStarted ? "in_progress" : "pending";
    if (nextStatus !== ms.status) {
      await admin
        .from("project_milestones")
        .update({
          status: nextStatus,
          completed_at: nextStatus === "completed" ? ms.completed_at || nowIso : null,
          updated_at: nowIso,
        })
        .eq("organization_id", organizationId)
        .eq("id", ms.id);
    }
  }
}

export async function createMilestoneInDb(
  rawUserId: string,
  projectId: string,
  input: {
    title: string;
    description?: string;
    dueDate?: string | null;
    position?: number;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const title = String(input.title || "").trim();
  if (!title) return { ok: false, status: 400, error: "Título do marco é obrigatório." };

  const { data, error } = await admin
    .from("project_milestones")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      title,
      description: input.description || "",
      due_date: input.dueDate || null,
      position: Number(input.position || 0),
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar marco." };
  }
  return { ok: true, status: 201, milestone: data };
}

export async function updateMilestoneInDb(
  rawUserId: string,
  projectId: string,
  milestoneId: string,
  patch: {
    title?: string;
    description?: string;
    dueDate?: string | null;
    status?: "pending" | "in_progress" | "completed";
    position?: number;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const nowIso = new Date().toISOString();
  const updateData: Record<string, any> = { updated_at: nowIso };
  if (patch.title !== undefined) updateData.title = patch.title.trim();
  if (patch.description !== undefined) updateData.description = patch.description;
  if (patch.dueDate !== undefined) updateData.due_date = patch.dueDate;
  if (patch.position !== undefined) updateData.position = patch.position;
  if (patch.status !== undefined) {
    updateData.status = patch.status;
    updateData.completed_at = patch.status === "completed" ? nowIso : null;
  }

  const { data, error } = await admin
    .from("project_milestones")
    .update(updateData)
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", milestoneId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, status: error ? 500 : 404, error: error?.message || "Marco não encontrado." };
  }
  return { ok: true, status: 200, milestone: data };
}

export async function deleteMilestoneInDb(
  rawUserId: string,
  projectId: string,
  milestoneId: string
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from("project_milestones")
    .update({ deleted_at: nowIso, updated_at: nowIso })
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", milestoneId);

  if (error) return { ok: false, status: 500, error: error.message };
  return { ok: true, status: 200 };
}

export async function createTaskInDb(
  rawUserId: string,
  projectId: string,
  input: {
    title: string;
    description?: string;
    milestoneId?: string | null;
    parentTaskId?: string | null;
    assigneeId?: string | null;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueAt?: string | null;
    position?: number;
    isClientDependency?: boolean;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const title = String(input.title || "").trim();
  if (!title) return { ok: false, status: 400, error: "Título da tarefa é obrigatório." };

  const status: TaskStatus = input.status || "todo";
  const nowIso = new Date().toISOString();

  const { data, error } = await admin
    .from("project_tasks")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      milestone_id: input.milestoneId || null,
      parent_task_id: input.parentTaskId || null,
      title,
      description: input.description || "",
      assignee_id: input.assigneeId || null,
      status,
      priority: input.priority || "medium",
      due_at: input.dueAt || null,
      completed_at: status === "done" ? nowIso : null,
      position: Number(input.position || 0),
      is_client_dependency: Boolean(input.isClientDependency),
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar tarefa." };
  }

  await recalculateProjectAndMilestones(admin, ctx.organizationId, projectId);
  return { ok: true, status: 201, task: data };
}

export async function updateTaskInDb(
  rawUserId: string,
  projectId: string,
  taskId: string,
  patch: {
    title?: string;
    description?: string;
    milestoneId?: string | null;
    assigneeId?: string | null;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueAt?: string | null;
    position?: number;
    isClientDependency?: boolean;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const nowIso = new Date().toISOString();
  const updateData: Record<string, any> = { updated_at: nowIso };
  if (patch.title !== undefined) updateData.title = patch.title.trim();
  if (patch.description !== undefined) updateData.description = patch.description;
  if (patch.milestoneId !== undefined) updateData.milestone_id = patch.milestoneId;
  if (patch.assigneeId !== undefined) updateData.assignee_id = patch.assigneeId;
  if (patch.priority !== undefined) updateData.priority = patch.priority;
  if (patch.dueAt !== undefined) updateData.due_at = patch.dueAt;
  if (patch.position !== undefined) updateData.position = patch.position;
  if (patch.isClientDependency !== undefined) {
    updateData.is_client_dependency = patch.isClientDependency;
  }
  if (patch.status !== undefined) {
    updateData.status = patch.status;
    updateData.completed_at = patch.status === "done" ? nowIso : null;
  }

  const { data, error } = await admin
    .from("project_tasks")
    .update(updateData)
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", taskId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, status: error ? 500 : 404, error: error?.message || "Tarefa não encontrada." };
  }

  await recalculateProjectAndMilestones(admin, ctx.organizationId, projectId);
  return { ok: true, status: 200, task: data };
}

export async function deleteTaskInDb(
  rawUserId: string,
  projectId: string,
  taskId: string
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from("project_tasks")
    .update({ deleted_at: nowIso, updated_at: nowIso })
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", taskId);

  if (error) return { ok: false, status: 500, error: error.message };

  await recalculateProjectAndMilestones(admin, ctx.organizationId, projectId);
  return { ok: true, status: 200 };
}
