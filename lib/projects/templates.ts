import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";
import { addBusinessDays, ProjectPriority, ProjectType } from "./state-machine";
import { createProjectInDb } from "./repository";
import { recalculateProjectAndMilestones } from "./tasks-milestones";

export interface TemplateMilestoneDef {
  key?: string;
  title: string;
  description?: string;
  relativeBusinessDays: number;
}

export interface TemplateTaskDef {
  title: string;
  description?: string;
  milestoneKey?: string;
  milestoneIndex?: number;
  relativeBusinessDays: number;
  priority?: ProjectPriority;
  isClientDependency?: boolean;
  subtasks?: Array<{ title: string }>;
}

export async function listProjectTemplatesInDb(rawUserId: string) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { templates: [] };
  }

  const { data } = await admin
    .from("project_templates")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  return { templates: data || [] };
}

export async function createProjectTemplateInDb(
  rawUserId: string,
  input: {
    name: string;
    description?: string;
    projectType?: ProjectType;
    defaultPriority?: ProjectPriority;
    defaultStageId?: string;
    estimatedBusinessDays?: number;
    milestonesSchema?: TemplateMilestoneDef[];
    tasksSchema?: TemplateTaskDef[];
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const name = String(input.name || "").trim();
  if (!name) return { ok: false, status: 400, error: "Nome do template é obrigatório." };

  const { data, error } = await admin
    .from("project_templates")
    .insert({
      organization_id: ctx.organizationId,
      name,
      description: input.description || "",
      project_type: input.projectType || "other",
      default_priority: input.defaultPriority || "medium",
      default_stage_id: input.defaultStageId || "iniciacao",
      estimated_business_days: Math.max(1, Number(input.estimatedBusinessDays || 10)),
      milestones_schema: Array.isArray(input.milestonesSchema) ? input.milestonesSchema : [],
      tasks_schema: Array.isArray(input.tasksSchema) ? input.tasksSchema : [],
      created_by: ctx.userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar template." };
  }
  return { ok: true, status: 201, template: data };
}

export async function deleteProjectTemplateInDb(rawUserId: string, templateId: string) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from("project_templates")
    .update({ deleted_at: nowIso, updated_at: nowIso })
    .eq("organization_id", ctx.organizationId)
    .eq("id", templateId);

  if (error) return { ok: false, status: 500, error: error.message };
  return { ok: true, status: 200 };
}

/**
 * Instancia um projeto completo a partir de um template com prazos em dias úteis.
 */
export async function instantiateProjectFromTemplateInDb(
  rawUserId: string,
  input: {
    templateId: string;
    title: string;
    clientId?: string | null;
    clientName?: string;
    dealId?: string | null;
    ownerId?: string | null;
    startDate?: string;
    contractValueCents?: number;
    tags?: string[];
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const { data: tpl } = await admin
    .from("project_templates")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .eq("id", input.templateId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!tpl) {
    return { ok: false, status: 404, error: "Template não encontrado." };
  }

  const startDate = input.startDate || new Date().toISOString().slice(0, 10);
  const dueDate = addBusinessDays(startDate, Number(tpl.estimated_business_days || 10));

  const created = await createProjectInDb(rawUserId, {
    title: input.title || tpl.name,
    description: tpl.description || "",
    clientId: input.clientId,
    clientName: input.clientName,
    dealId: input.dealId,
    ownerId: input.ownerId,
    stageId: tpl.default_stage_id || "iniciacao",
    projectType: tpl.project_type || "other",
    priority: tpl.default_priority || "medium",
    contractValueCents: input.contractValueCents,
    startDate,
    dueDate,
    tags: input.tags,
  });

  if (!created.ok || !created.project) {
    return created;
  }

  const projectId = created.project.id;
  const milestonesSchema: TemplateMilestoneDef[] = Array.isArray(tpl.milestones_schema)
    ? tpl.milestones_schema
    : [];
  const tasksSchema: TemplateTaskDef[] = Array.isArray(tpl.tasks_schema)
    ? tpl.tasks_schema
    : [];

  // Inserir marcos e mapear chaves/índices -> UUIDs gerados
  const milestoneMapByKey = new Map<string, string>();
  const milestoneIdsByIndex: string[] = [];

  for (let i = 0; i < milestonesSchema.length; i += 1) {
    const msDef = milestonesSchema[i];
    const msDue = addBusinessDays(startDate, Number(msDef.relativeBusinessDays || 0));
    const { data: msRow } = await admin
      .from("project_milestones")
      .insert({
        organization_id: ctx.organizationId,
        project_id: projectId,
        title: msDef.title,
        description: msDef.description || "",
        due_date: msDue,
        position: i,
      })
      .select("id")
      .single();

    if (msRow?.id) {
      milestoneIdsByIndex[i] = msRow.id;
      if (msDef.key) milestoneMapByKey.set(msDef.key, msRow.id);
    }
  }

  // Inserir tarefas e subtarefas com prazos relativos em dias úteis
  for (let i = 0; i < tasksSchema.length; i += 1) {
    const tDef = tasksSchema[i];
    const resolvedMilestoneId =
      (tDef.milestoneKey ? milestoneMapByKey.get(tDef.milestoneKey) : undefined) ||
      (typeof tDef.milestoneIndex === "number"
        ? milestoneIdsByIndex[tDef.milestoneIndex]
        : undefined) ||
      null;

    const dueDateStr = addBusinessDays(startDate, Number(tDef.relativeBusinessDays || 1));
    const { data: taskRow } = await admin
      .from("project_tasks")
      .insert({
        organization_id: ctx.organizationId,
        project_id: projectId,
        milestone_id: resolvedMilestoneId,
        title: tDef.title,
        description: tDef.description || "",
        priority: tDef.priority || "medium",
        due_at: `${dueDateStr}T18:00:00Z`,
        position: i,
        is_client_dependency: Boolean(tDef.isClientDependency),
      })
      .select("id")
      .single();

    if (taskRow?.id && Array.isArray(tDef.subtasks) && tDef.subtasks.length > 0) {
      const subRows = tDef.subtasks.map((sub, subIdx) => ({
        organization_id: ctx.organizationId,
        project_id: projectId,
        milestone_id: resolvedMilestoneId,
        parent_task_id: taskRow.id,
        title: sub.title,
        due_at: `${dueDateStr}T18:00:00Z`,
        position: subIdx,
      }));
      await admin.from("project_tasks").insert(subRows);
    }
  }

  await recalculateProjectAndMilestones(admin, ctx.organizationId, projectId);
  return created;
}
