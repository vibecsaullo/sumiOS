import type { OrgContext } from "@/lib/supabase/org";

export type CalendarEventKind = "appointment" | "block" | "task";
export type CalendarEventStatus =
  | "scheduled"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";
export type ReminderStatus = "none" | "pending" | "sent" | "cancelled";

export interface CalendarEventRecord {
  id: string;
  organization_id: string;
  title: string;
  description: string;
  start_at: string; // UTC ISO 8601
  end_at: string; // UTC ISO 8601
  kind: CalendarEventKind;
  status: CalendarEventStatus;
  category: string;
  event_type: "call" | "delivery" | "meeting" | "payment";
  owner_id: string | null;
  owner_name: string;
  owner_avatar?: string | null;
  lead_id: string | null;
  deal_id: string | null;
  client_id: string | null;
  client_name: string;
  meeting_link: string | null;
  series_id: string | null;
  session_number: number | null;
  total_sessions: number | null;
  reminder_at: string | null;
  reminder_status: ReminderStatus;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface AvailabilityRuleRecord {
  id?: string;
  organization_id: string;
  owner_id: string | null;
  day_of_week: number; // 0 = Domingo .. 6 = Sábado
  start_time: string;
  end_time: string;
  active: boolean;
}

export interface WaitlistRecord {
  id: string;
  organization_id: string;
  lead_id: string | null;
  client_name: string;
  contact_phone: string;
  preferred_owner_id: string | null;
  preferred_owner_name: string;
  category: string;
  desired_window: string;
  notes: string;
  status: "waiting" | "scheduled" | "dismissed";
  created_at: string;
  updated_at: string;
}

export function hasTimeOverlap(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string
): boolean {
  const aS = new Date(aStartIso).getTime();
  const aE = new Date(aEndIso).getTime();
  const bS = new Date(bStartIso).getTime();
  const bE = new Date(bEndIso).getTime();
  if (!Number.isFinite(aS) || !Number.isFinite(aE) || !Number.isFinite(bS) || !Number.isFinite(bE)) {
    return false;
  }
  // Regra estrita de interseção: novo_inicio < existente_fim AND novo_fim > existente_inicio
  return aS < bE && aE > bS;
}

export function computeReminderState(
  startAtUtc: string,
  status: CalendarEventStatus,
  reminderMinutesBefore = 30
): { reminder_at: string | null; reminder_status: ReminderStatus } {
  if (status === "cancelled" || status === "no_show" || status === "completed") {
    return { reminder_at: null, reminder_status: "cancelled" };
  }
  if (!reminderMinutesBefore || reminderMinutesBefore <= 0) {
    return { reminder_at: null, reminder_status: "none" };
  }
  const startMs = new Date(startAtUtc).getTime();
  if (!Number.isFinite(startMs)) {
    return { reminder_at: null, reminder_status: "none" };
  }
  const reminderIso = new Date(startMs - reminderMinutesBefore * 60 * 1000).toISOString();
  return { reminder_at: reminderIso, reminder_status: "pending" };
}

function mapCategoryToLegacyEventType(
  category?: string
): "call" | "delivery" | "meeting" | "payment" {
  const c = (category || "").toLowerCase();
  if (c.includes("lig") || c.includes("call") || c.includes("follow")) return "call";
  if (c.includes("entreg") || c.includes("demo")) return "delivery";
  if (c.includes("pag") || c.includes("cobr")) return "payment";
  return "meeting";
}

function toLegacyDateAndTime(startAtUtc: string): { event_date: string; event_time: string } {
  const d = new Date(startAtUtc);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return { event_date: `${yyyy}-${mm}-${dd}`, event_time: `${hh}:${min}` };
}

export async function listCalendarEventsInWindow(
  ctx: OrgContext,
  params: {
    start: string;
    end: string;
    ownerId?: string | null;
    status?: string | null;
    category?: string | null;
    leadId?: string | null;
    kind?: string | null;
  }
): Promise<CalendarEventRecord[]> {
  let query = ctx.admin
    .from("calendar_events")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .lt("start_at", params.end)
    .gt("end_at", params.start)
    .order("start_at", { ascending: true });

  if (params.ownerId && params.ownerId !== "all") {
    query = query.eq("owner_id", params.ownerId);
  }
  if (params.status && params.status !== "all") {
    query = query.eq("status", params.status);
  }
  if (params.category && params.category !== "all") {
    query = query.eq("category", params.category);
  }
  if (params.leadId && params.leadId !== "all") {
    query = query.eq("lead_id", params.leadId);
  }
  if (params.kind && params.kind !== "all") {
    query = query.eq("kind", params.kind);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return attachOwnerAvatars(ctx, (data || []) as CalendarEventRecord[]);
}

async function attachOwnerAvatars(
  ctx: OrgContext,
  records: CalendarEventRecord[]
): Promise<CalendarEventRecord[]> {
  if (!records.length) return records;
  const userIds = Array.from(
    new Set(
      records
        .map((r: any) => r.owner_id || r.created_by)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  );
  if (userIds.length === 0) return records;

  try {
    const { data: profs } = await ctx.admin
      .from("profiles")
      .select("id, full_name, avatar_url")
      .in("id", userIds);

    const profileMap = new Map<string, { full_name?: string | null; avatar_url?: string | null }>();
    for (const p of profs || []) {
      profileMap.set(p.id, { full_name: p.full_name, avatar_url: p.avatar_url });
    }

    return records.map((r: any) => {
      const uid = r.owner_id || r.created_by;
      const prof = uid ? profileMap.get(uid) : undefined;
      return {
        ...r,
        owner_name: r.owner_name || prof?.full_name || "",
        owner_avatar: prof?.avatar_url || null,
      } as CalendarEventRecord;
    });
  } catch {
    return records;
  }
}

export async function checkCalendarConflict(
  ctx: OrgContext,
  params: {
    ownerId: string | null;
    startAt: string;
    endAt: string;
    excludeEventId?: string;
  }
): Promise<{ conflict: boolean; conflictingEvent?: CalendarEventRecord }> {
  let query = ctx.admin
    .from("calendar_events")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .neq("kind", "task")
    .lt("start_at", params.endAt)
    .gt("end_at", params.startAt)
    .not("status", "in", '("cancelled","no_show")');

  if (params.ownerId) {
    // Bloqueia choque com eventos do mesmo responsável OU bloqueios globais (owner_id is null, kind = block)
    query = query.or(`owner_id.eq.${params.ownerId},and(owner_id.is.null,kind.eq.block)`);
  }
  if (params.excludeEventId) {
    query = query.neq("id", params.excludeEventId);
  }

  const { data, error } = await query.limit(5);
  if (error) throw new Error(error.message);

  const hit = (data || []).find((ev: any) =>
    hasTimeOverlap(params.startAt, params.endAt, ev.start_at, ev.end_at)
  );
  if (!hit) return { conflict: false };
  return { conflict: true, conflictingEvent: hit as CalendarEventRecord };
}

export async function createCalendarEvent(
  ctx: OrgContext,
  input: {
    title: string;
    description?: string;
    start_at: string;
    end_at: string;
    kind?: CalendarEventKind;
    status?: CalendarEventStatus;
    category?: string;
    owner_id?: string | null;
    owner_name?: string;
    lead_id?: string | null;
    deal_id?: string | null;
    client_name?: string;
    meeting_link?: string | null;
    series_id?: string | null;
    session_number?: number | null;
    total_sessions?: number | null;
    recurrence?: "none" | "daily" | "weekly" | "monthly" | "yearly";
    recurrence_count?: number;
    reminder_minutes_before?: number;
  }
): Promise<
  | { ok: true; event: CalendarEventRecord }
  | { ok: false; status: number; error: string; conflictingEvent?: CalendarEventRecord }
> {
  const startMs = new Date(input.start_at).getTime();
  const endMs = new Date(input.end_at).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
    return {
      ok: false,
      status: 400,
      error: "Horário inválido: a data/hora de término deve ser posterior ao início.",
    };
  }

  const startAtUtc = new Date(startMs).toISOString();
  const endAtUtc = new Date(endMs).toISOString();
  const ownerId = input.owner_id === undefined ? ctx.userId : input.owner_id;
  const kind: CalendarEventKind =
    input.kind === "block" ? "block" : input.kind === "task" ? "task" : "appointment";
  const status: CalendarEventStatus = input.status || "scheduled";

  const recType = input.recurrence || (input.total_sessions && input.total_sessions > 1 ? "weekly" : "none");
  const requestedCount =
    recType !== "none"
      ? input.recurrence_count || input.total_sessions || (recType === "daily" ? 5 : 4)
      : 1;
  const totalSessions =
    kind !== "block" && recType !== "none" && requestedCount > 1
      ? Math.min(24, Math.floor(requestedCount))
      : 1;
  const seriesId = totalSessions > 1 ? input.series_id || crypto.randomUUID() : input.series_id || null;
  const durationMs = endMs - startMs;
  const category =
    input.category || (kind === "block" ? "Bloqueio" : kind === "task" ? "Tarefa" : "Reunião");

  const advanceOccurrence = (baseMs: number, index: number): number => {
    if (index === 0) return baseMs;
    const d = new Date(baseMs);
    if (recType === "daily") d.setUTCDate(d.getUTCDate() + index);
    else if (recType === "weekly") d.setUTCDate(d.getUTCDate() + index * 7);
    else if (recType === "monthly") d.setUTCMonth(d.getUTCMonth() + index);
    else if (recType === "yearly") d.setUTCFullYear(d.getUTCFullYear() + index);
    return d.getTime();
  };

  const rowsToInsert: any[] = [];
  for (let i = 0; i < totalSessions; i++) {
    const occStartMs = advanceOccurrence(startMs, i);
    const occEndMs = occStartMs + durationMs;
    const occStartUtc = new Date(occStartMs).toISOString();
    const occEndUtc = new Date(occEndMs).toISOString();

    if (kind !== "task" && status !== "cancelled" && status !== "no_show") {
      const conflictCheck = await checkCalendarConflict(ctx, {
        ownerId,
        startAt: occStartUtc,
        endAt: occEndUtc,
      });
      if (conflictCheck.conflict && conflictCheck.conflictingEvent) {
        const c = conflictCheck.conflictingEvent;
        return {
          ok: false,
          status: 409,
          error:
            totalSessions > 1
              ? `Conflito na Sessão ${i + 1} de ${totalSessions}: choque com "${c.title}".`
              : `Conflito de horário: já existe "${c.title}" (${
                  c.kind === "block" ? "Bloqueio" : "Compromisso"
                }) neste intervalo.`,
          conflictingEvent: c,
        };
      }
    }

    const rem =
      kind === "block"
        ? { reminder_at: null, reminder_status: "none" as ReminderStatus }
        : computeReminderState(occStartUtc, status, input.reminder_minutes_before ?? 30);

    const legacy = toLegacyDateAndTime(occStartUtc);
    rowsToInsert.push({
      organization_id: ctx.organizationId,
      created_by: ctx.userId,
      title: input.title.trim(),
      notes: (input.description || "").trim(),
      start_at: occStartUtc,
      end_at: occEndUtc,
      event_date: legacy.event_date,
      event_time: legacy.event_time,
      kind,
      status,
      category,
      event_type: mapCategoryToLegacyEventType(category),
      owner_id: ownerId,
      owner_name: (input.owner_name || "").trim(),
      lead_id: input.lead_id || null,
      deal_id: input.deal_id || null,
      client_name: (input.client_name || "").trim(),
      meeting_link: input.meeting_link || null,
      series_id: seriesId,
      session_number: totalSessions > 1 ? i + 1 : input.session_number ?? null,
      total_sessions: totalSessions > 1 ? totalSessions : null,
      reminder_at: rem.reminder_at,
      reminder_status: rem.reminder_status,
      completed: status === "completed",
      updated_at: new Date().toISOString(),
    });
  }

  const { data, error } = await ctx.admin
    .from("calendar_events")
    .insert(rowsToInsert)
    .select("*");

  if (error || !data || data.length === 0) {
    return { ok: false, status: 500, error: error?.message || "Erro ao criar evento." };
  }

  const [enriched] = await attachOwnerAvatars(ctx, [data[0] as CalendarEventRecord]);
  return { ok: true, event: enriched || (data[0] as CalendarEventRecord) };
}

export async function updateCalendarEvent(
  ctx: OrgContext,
  eventId: string,
  patch: Partial<{
    title: string;
    description: string;
    start_at: string;
    end_at: string;
    kind: CalendarEventKind;
    status: CalendarEventStatus;
    category: string;
    owner_id: string | null;
    owner_name: string;
    lead_id: string | null;
    deal_id: string | null;
    client_name: string;
    meeting_link: string | null;
    reminder_minutes_before: number;
  }>
): Promise<
  | { ok: true; event: CalendarEventRecord; waitlistSuggestions?: WaitlistRecord[] }
  | { ok: false; status: number; error: string; conflictingEvent?: CalendarEventRecord }
> {
  const { data: existing, error: fetchErr } = await ctx.admin
    .from("calendar_events")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .eq("id", eventId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { ok: false, status: 404, error: "Evento não encontrado." };
  }

  const nextStartIso = patch.start_at
    ? new Date(patch.start_at).toISOString()
    : existing.start_at;
  const nextEndIso = patch.end_at
    ? new Date(patch.end_at).toISOString()
    : existing.end_at;
  const nextOwnerId =
    patch.owner_id !== undefined ? patch.owner_id : existing.owner_id;
  const nextStatus: CalendarEventStatus = patch.status || existing.status;
  const nextKind: CalendarEventKind = patch.kind || existing.kind;

  if (new Date(nextStartIso).getTime() >= new Date(nextEndIso).getTime()) {
    return {
      ok: false,
      status: 400,
      error: "Horário inválido: término deve ser posterior ao início.",
    };
  }

  const timeOrOwnerChanged =
    nextStartIso !== existing.start_at ||
    nextEndIso !== existing.end_at ||
    nextOwnerId !== existing.owner_id ||
    (existing.status !== nextStatus && nextStatus !== "cancelled" && nextStatus !== "no_show");

  if (nextKind !== "task" && timeOrOwnerChanged && nextStatus !== "cancelled" && nextStatus !== "no_show") {
    const conflictCheck = await checkCalendarConflict(ctx, {
      ownerId: nextOwnerId,
      startAt: nextStartIso,
      endAt: nextEndIso,
      excludeEventId: eventId,
    });
    if (conflictCheck.conflict && conflictCheck.conflictingEvent) {
      const c = conflictCheck.conflictingEvent;
      return {
        ok: false,
        status: 409,
        error: `Conflito de horário: choque com "${c.title}".`,
        conflictingEvent: c,
      };
    }
  }

  const rem =
    nextKind === "block"
      ? { reminder_at: null, reminder_status: "none" as ReminderStatus }
      : timeOrOwnerChanged || patch.status !== undefined
      ? computeReminderState(nextStartIso, nextStatus, patch.reminder_minutes_before ?? 30)
      : {
          reminder_at: existing.reminder_at,
          reminder_status: existing.reminder_status,
        };

  const legacy = toLegacyDateAndTime(nextStartIso);
  const nextCategory = patch.category ?? existing.category;

  const { data: updated, error: updErr } = await ctx.admin
    .from("calendar_events")
    .update({
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      notes: patch.description !== undefined ? patch.description.trim() : existing.notes,
      start_at: nextStartIso,
      end_at: nextEndIso,
      event_date: legacy.event_date,
      event_time: legacy.event_time,
      kind: nextKind,
      status: nextStatus,
      category: nextCategory,
      event_type: mapCategoryToLegacyEventType(nextCategory),
      owner_id: nextOwnerId,
      owner_name: patch.owner_name !== undefined ? patch.owner_name : existing.owner_name,
      lead_id: patch.lead_id !== undefined ? patch.lead_id : existing.lead_id,
      deal_id: patch.deal_id !== undefined ? patch.deal_id : existing.deal_id,
      client_name: patch.client_name !== undefined ? patch.client_name : existing.client_name,
      meeting_link: patch.meeting_link !== undefined ? patch.meeting_link : existing.meeting_link,
      reminder_at: rem.reminder_at,
      reminder_status: rem.reminder_status,
      completed: nextStatus === "completed",
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", ctx.organizationId)
    .eq("id", eventId)
    .select("*")
    .single();

  if (updErr || !updated) {
    return { ok: false, status: 500, error: updErr?.message || "Erro ao atualizar evento." };
  }

  // Se o evento foi cancelado, buscar contatos compatíveis na lista de espera
  let waitlistSuggestions: WaitlistRecord[] | undefined;
  if (nextStatus === "cancelled" && existing.status !== "cancelled") {
    const { data: wl } = await ctx.admin
      .from("calendar_waitlist")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("status", "waiting")
      .order("created_at", { ascending: true })
      .limit(10);

    waitlistSuggestions = ((wl || []) as WaitlistRecord[]).filter(
      (item) =>
        (!item.preferred_owner_id || item.preferred_owner_id === nextOwnerId) &&
        (!item.category || item.category === nextCategory)
    );
  }

  return { ok: true, event: updated as CalendarEventRecord, waitlistSuggestions };
}

export async function deleteCalendarEvent(
  ctx: OrgContext,
  eventId: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await ctx.admin
    .from("calendar_events")
    .delete()
    .eq("organization_id", ctx.organizationId)
    .eq("id", eventId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ─── Regras de Disponibilidade / Expediente ──────────────────────────────────
export async function listAvailabilityRules(
  ctx: OrgContext,
  ownerId?: string | null
): Promise<AvailabilityRuleRecord[]> {
  let q = ctx.admin
    .from("availability_rules")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .order("day_of_week", { ascending: true });
  if (ownerId) q = q.eq("owner_id", ownerId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []) as AvailabilityRuleRecord[];
}

export async function upsertAvailabilityRules(
  ctx: OrgContext,
  ownerId: string | null,
  rules: Array<{
    day_of_week: number;
    start_time: string;
    end_time: string;
    active: boolean;
  }>
): Promise<AvailabilityRuleRecord[]> {
  const rows = rules.map((r) => ({
    organization_id: ctx.organizationId,
    owner_id: ownerId ?? ctx.userId,
    day_of_week: r.day_of_week,
    start_time: r.start_time,
    end_time: r.end_time,
    active: r.active,
    updated_at: new Date().toISOString(),
  }));
  const { data, error } = await ctx.admin
    .from("availability_rules")
    .upsert(rows, { onConflict: "organization_id,owner_id,day_of_week" })
    .select("*");
  if (error) throw new Error(error.message);
  return (data || []) as AvailabilityRuleRecord[];
}

// ─── Lista de Espera (Waitlist) ──────────────────────────────────────────────
export async function listWaitlist(
  ctx: OrgContext,
  status?: string | null
): Promise<WaitlistRecord[]> {
  let q = ctx.admin
    .from("calendar_waitlist")
    .select("*")
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: true });
  if (status && status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []) as WaitlistRecord[];
}

export async function createWaitlistEntry(
  ctx: OrgContext,
  input: {
    lead_id?: string | null;
    client_name: string;
    contact_phone?: string;
    preferred_owner_id?: string | null;
    preferred_owner_name?: string;
    category?: string;
    desired_window?: string;
    notes?: string;
  }
): Promise<WaitlistRecord> {
  const { data, error } = await ctx.admin
    .from("calendar_waitlist")
    .insert({
      organization_id: ctx.organizationId,
      lead_id: input.lead_id || null,
      client_name: input.client_name.trim(),
      contact_phone: (input.contact_phone || "").trim(),
      preferred_owner_id: input.preferred_owner_id || null,
      preferred_owner_name: (input.preferred_owner_name || "").trim(),
      category: input.category || "Reunião",
      desired_window: input.desired_window || "Qualquer horário",
      notes: (input.notes || "").trim(),
      status: "waiting",
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Erro ao adicionar na lista de espera.");
  return data as WaitlistRecord;
}

export async function updateWaitlistEntry(
  ctx: OrgContext,
  id: string,
  patch: Partial<{
    status: "waiting" | "scheduled" | "dismissed";
    desired_window: string;
    notes: string;
  }>
): Promise<WaitlistRecord> {
  const { data, error } = await ctx.admin
    .from("calendar_waitlist")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("organization_id", ctx.organizationId)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Erro ao atualizar lista de espera.");
  return data as WaitlistRecord;
}

export async function deleteWaitlistEntry(ctx: OrgContext, id: string): Promise<void> {
  const { error } = await ctx.admin
    .from("calendar_waitlist")
    .delete()
    .eq("organization_id", ctx.organizationId)
    .eq("id", id);
  if (error) throw new Error(error.message);
}
