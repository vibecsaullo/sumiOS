import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";

export function validateHttpUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ─── LINKS DO PROJETO ────────────────────────────────────────────────────────
export async function createProjectLinkInDb(
  rawUserId: string,
  projectId: string,
  input: { category?: string; label: string; url: string }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const safeUrl = validateHttpUrl(input.url || "");
  if (!safeUrl) {
    return { ok: false, status: 400, error: "URL inválida. Use http:// ou https://." };
  }
  const label = String(input.label || "").trim();
  if (!label) return { ok: false, status: 400, error: "Rótulo do link é obrigatório." };

  const { data, error } = await admin
    .from("project_links")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      category: input.category || "other",
      label,
      url: safeUrl,
      created_by: ctx.userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao salvar link." };
  }
  return { ok: true, status: 201, link: data };
}

export async function deleteProjectLinkInDb(
  rawUserId: string,
  projectId: string,
  linkId: string
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const { error } = await admin
    .from("project_links")
    .update({ deleted_at: new Date().toISOString() })
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", linkId);
  if (error) return { ok: false, status: 500, error: error.message };
  return { ok: true, status: 200 };
}

// ─── ANEXOS EM STORAGE PRÓPRIO ───────────────────────────────────────────────
export async function uploadProjectAttachmentInDb(
  rawUserId: string,
  projectId: string,
  file: { name: string; type: string; size: number; buffer: Buffer }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const bucket = "project-files";
  await admin.storage.createBucket(bucket, { public: false }).catch(() => null);

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${ctx.organizationId}/${projectId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await admin.storage
    .from(bucket)
    .upload(storagePath, file.buffer, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });

  if (uploadError) {
    return { ok: false, status: 500, error: uploadError.message };
  }

  const { data, error } = await admin
    .from("project_attachments")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      storage_bucket: bucket,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: file.type || "application/octet-stream",
      size_bytes: file.size || 0,
      uploaded_by: ctx.userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao registrar anexo." };
  }

  const { data: signed } = await admin.storage
    .from(bucket)
    .createSignedUrl(storagePath, 3600);

  return {
    ok: true,
    status: 201,
    attachment: { ...data, signedUrl: signed?.signedUrl || null },
  };
}

export async function deleteProjectAttachmentInDb(
  rawUserId: string,
  projectId: string,
  attachmentId: string
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const { error } = await admin
    .from("project_attachments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", attachmentId);
  if (error) return { ok: false, status: 500, error: error.message };
  return { ok: true, status: 200 };
}

// ─── ENTREGÁVEIS E RODADAS DE REVISÃO ────────────────────────────────────────
export async function createProjectDeliverableInDb(
  rawUserId: string,
  projectId: string,
  input: {
    title: string;
    description?: string;
    externalUrl?: string;
    attachmentId?: string | null;
    approvalStatus?: "draft" | "sent_for_review" | "changes_requested" | "approved";
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const title = String(input.title || "").trim();
  if (!title) return { ok: false, status: 400, error: "Título do entregável é obrigatório." };

  const safeUrl = input.externalUrl ? validateHttpUrl(input.externalUrl) : "";
  if (input.externalUrl && safeUrl === null) {
    return { ok: false, status: 400, error: "URL do entregável inválida." };
  }

  const { data: existing } = await admin
    .from("project_deliverables")
    .select("version")
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .is("deleted_at", null)
    .order("version", { ascending: false })
    .limit(1);

  const nextVersion = existing && existing[0]?.version ? Number(existing[0].version) + 1 : 1;
  const approvalStatus = input.approvalStatus || "draft";
  const nowIso = new Date().toISOString();

  const { data, error } = await admin
    .from("project_deliverables")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      title,
      text: title,
      description: input.description || "",
      version: nextVersion,
      attachment_id: input.attachmentId || null,
      external_url: safeUrl || "",
      approval_status: approvalStatus,
      done: approvalStatus === "approved",
      sent_at: approvalStatus === "sent_for_review" ? nowIso : null,
      reviewed_at: approvalStatus === "approved" ? nowIso : null,
      updated_at: nowIso,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar entregável." };
  }
  return { ok: true, status: 201, deliverable: data };
}

export async function updateDeliverableReviewInDb(
  rawUserId: string,
  projectId: string,
  deliverableId: string,
  patch: {
    approvalStatus?: "draft" | "sent_for_review" | "changes_requested" | "approved";
    reviewNotes?: string;
    reviewedByName?: string;
    done?: boolean;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const nowIso = new Date().toISOString();
  const updateData: Record<string, any> = { updated_at: nowIso };
  if (patch.reviewNotes !== undefined) updateData.review_notes = patch.reviewNotes;
  if (patch.reviewedByName !== undefined) updateData.reviewed_by_name = patch.reviewedByName;
  if (patch.done !== undefined) updateData.done = patch.done;

  if (patch.approvalStatus) {
    updateData.approval_status = patch.approvalStatus;
    if (patch.approvalStatus === "sent_for_review") {
      updateData.sent_at = nowIso;
    }
    if (patch.approvalStatus === "approved" || patch.approvalStatus === "changes_requested") {
      updateData.reviewed_at = nowIso;
      updateData.done = patch.approvalStatus === "approved";
    }
  }

  const { data, error } = await admin
    .from("project_deliverables")
    .update(updateData)
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", deliverableId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, status: error ? 500 : 404, error: error?.message || "Entregável não encontrado." };
  }
  return { ok: true, status: 200, deliverable: data };
}

// ─── FINANCEIRO DO PROJETO (SEM DUPLICAR RECEITA EM RELATÓRIOS) ──────────────
export async function createBillingItemInDb(
  rawUserId: string,
  projectId: string,
  input: {
    kind?: "installment" | "extra" | "direct_cost";
    title: string;
    amountCents: number;
    dueDate?: string | null;
    status?: "pending" | "paid" | "overdue" | "cancelled";
    notes?: string;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const title = String(input.title || "").trim();
  if (!title) return { ok: false, status: 400, error: "Título do lançamento é obrigatório." };

  const status = input.status || "pending";
  const nowIso = new Date().toISOString();

  const { data, error } = await admin
    .from("project_billing_items")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      kind: input.kind || "installment",
      title,
      amount_cents: Math.max(0, Math.round(Number(input.amountCents || 0))),
      due_date: input.dueDate || null,
      status,
      paid_at: status === "paid" ? nowIso : null,
      notes: input.notes || "",
      created_by: ctx.userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar lançamento." };
  }
  return { ok: true, status: 201, billingItem: data };
}

export async function updateBillingItemInDb(
  rawUserId: string,
  projectId: string,
  itemId: string,
  patch: {
    status?: "pending" | "paid" | "overdue" | "cancelled";
    title?: string;
    amountCents?: number;
    dueDate?: string | null;
    notes?: string;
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
  if (patch.amountCents !== undefined) updateData.amount_cents = Math.max(0, Math.round(patch.amountCents));
  if (patch.dueDate !== undefined) updateData.due_date = patch.dueDate;
  if (patch.notes !== undefined) updateData.notes = patch.notes;
  if (patch.status !== undefined) {
    updateData.status = patch.status;
    updateData.paid_at = patch.status === "paid" ? nowIso : null;
  }

  const { data, error } = await admin
    .from("project_billing_items")
    .update(updateData)
    .eq("organization_id", ctx.organizationId)
    .eq("project_id", projectId)
    .eq("id", itemId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, status: error ? 500 : 404, error: error?.message || "Lançamento não encontrado." };
  }
  return { ok: true, status: 200, billingItem: data };
}

// ─── NOTAS INTERNAS ──────────────────────────────────────────────────────────
export async function createProjectNoteInDb(
  rawUserId: string,
  projectId: string,
  content: string,
  authorName = "Equipe"
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  const clean = String(content || "").trim();
  if (!clean) return { ok: false, status: 400, error: "Conteúdo da nota é obrigatório." };

  const { data, error } = await admin
    .from("project_notes")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      author_id: ctx.userId,
      author_name: authorName,
      content: clean,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || "Erro ao salvar nota." };
  }
  return { ok: true, status: 201, note: data };
}

// ─── SINCRONIZAÇÃO COM CALENDÁRIO (calendar_events) ──────────────────────────
export async function syncProjectEventToCalendarInDb(
  rawUserId: string,
  projectId: string,
  input: {
    milestoneId?: string;
    title: string;
    eventDate: string;
    eventTime?: string;
    eventType?: "call" | "delivery" | "meeting" | "payment";
    notes?: string;
  }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const { data: project } = await admin
    .from("projects")
    .select("id, client_id, client_name, title")
    .eq("organization_id", ctx.organizationId)
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!project) return { ok: false, status: 404, error: "Projeto não encontrado." };

  let existingEventId: string | null = null;
  if (input.milestoneId) {
    const { data: ms } = await admin
      .from("project_milestones")
      .select("calendar_event_id")
      .eq("organization_id", ctx.organizationId)
      .eq("id", input.milestoneId)
      .maybeSingle();
    existingEventId = ms?.calendar_event_id || null;
  }

  if (existingEventId) {
    const { data: updated, error } = await admin
      .from("calendar_events")
      .update({
        title: input.title,
        event_date: input.eventDate,
        event_time: input.eventTime || "10:00",
        event_type: input.eventType || "delivery",
        notes: input.notes || "",
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", ctx.organizationId)
      .eq("id", existingEventId)
      .select("*")
      .maybeSingle();
    if (error) return { ok: false, status: 500, error: error.message };
    return { ok: true, status: 200, calendarEvent: updated };
  }

  const { data: inserted, error } = await admin
    .from("calendar_events")
    .insert({
      organization_id: ctx.organizationId,
      project_id: projectId,
      client_id: project.client_id || null,
      client_name: project.client_name || "",
      created_by: ctx.userId,
      title: input.title,
      event_type: input.eventType || "delivery",
      event_date: input.eventDate,
      event_time: input.eventTime || "10:00",
      notes: input.notes || `Projeto: ${project.title}`,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    return { ok: false, status: 500, error: error?.message || "Erro ao agendar no calendário." };
  }

  if (input.milestoneId) {
    await admin
      .from("project_milestones")
      .update({ calendar_event_id: inserted.id })
      .eq("organization_id", ctx.organizationId)
      .eq("id", input.milestoneId);
  }

  return { ok: true, status: 201, calendarEvent: inserted };
}
