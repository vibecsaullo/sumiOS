import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  CrmActivity,
  CrmCompany,
  CrmCustomFieldDefinition,
  CrmDeal,
  CrmTimelineEvent,
  Lead,
} from "@/components/leads/types";

const KEYS = {
  companies: "@sumios:crm-companies-v1",
  activities: "@sumios:crm-activities-v1",
  timeline: "@sumios:crm-timeline-v1",
  deals: "@sumios:crm-deals-v1",
  customFields: "@sumios:crm-custom-fields-v1",
  calendarEvents: "@sumios:calendar-events-v2",
};

function readStore<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStore<T>(key: string, value: T) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "crm" } }));
  } catch {}
}

// ─── Empresas (Entidade B2B Relacional) ──────────────────────────────────────
export function loadCrmCompanies(): CrmCompany[] {
  return readStore<CrmCompany[]>(KEYS.companies, []);
}

export function upsertCrmCompany(
  company: Omit<CrmCompany, "id" | "updatedAt"> & { id?: string }
): CrmCompany {
  const all = loadCrmCompanies();
  const cleanCnpj = (company.cnpj || "").replace(/\D/g, "");
  const cleanDomain = (company.domain || "").trim().toLowerCase();

  let existingIdx = company.id ? all.findIndex((c) => c.id === company.id) : -1;
  if (existingIdx < 0 && cleanCnpj.length === 14) {
    existingIdx = all.findIndex((c) => c.cnpj.replace(/\D/g, "") === cleanCnpj);
  }
  if (existingIdx < 0 && cleanDomain) {
    existingIdx = all.findIndex((c) => c.domain.trim().toLowerCase() === cleanDomain);
  }

  const nowIso = new Date().toISOString();
  if (existingIdx >= 0) {
    const updated: CrmCompany = {
      ...all[existingIdx],
      ...company,
      id: all[existingIdx].id,
      cnpj: cleanCnpj || all[existingIdx].cnpj,
      updatedAt: nowIso,
    };
    all[existingIdx] = updated;
    writeStore(KEYS.companies, all);
    return updated;
  }

  const created: CrmCompany = {
    ...company,
    id: company.id || `comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    cnpj: cleanCnpj,
    updatedAt: nowIso,
  };
  writeStore(KEYS.companies, [created, ...all]);
  return created;
}

// ─── Campos Personalizados ───────────────────────────────────────────────────
export function loadCustomFieldDefinitions(): CrmCustomFieldDefinition[] {
  return readStore<CrmCustomFieldDefinition[]>(KEYS.customFields, []);
}

export function saveCustomFieldDefinitions(defs: CrmCustomFieldDefinition[]) {
  writeStore(KEYS.customFields, defs);
}

// ─── Atividades (Próxima Atividade & Controle de Atraso) ──────────────────────
export function loadCrmActivities(leadId?: string): CrmActivity[] {
  const all = readStore<CrmActivity[]>(KEYS.activities, []);
  return leadId ? all.filter((a) => a.leadId === leadId) : all;
}

function syncActivityToCalendar(
  activity: CrmActivity,
  meta?: { clientName?: string; leadTitle?: string }
) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(KEYS.calendarEvents);
    const events: any[] = raw ? JSON.parse(raw) : [];
    const calId = `cal-crm-${activity.id}`;
    const typeLabel =
      activity.type === "call"
        ? "Ligação"
        : activity.type === "whatsapp"
        ? "WhatsApp"
        : activity.type === "email"
        ? "E-mail"
        : "Reunião";
    const calEvent = {
      id: calId,
      title: `${typeLabel}: ${activity.title}`,
      clientName: meta?.clientName || "Lead CRM",
      type: activity.type === "meeting" ? "meeting" : "call",
      date: activity.dueDate,
      time: activity.dueTime || "10:00",
      notes: meta?.leadTitle ? `Lead: ${meta.leadTitle}` : "Agendado pela Ficha do Lead",
      completed: activity.status === "completed",
    };
    const idx = events.findIndex((e) => e.id === calId);
    if (idx >= 0) {
      events[idx] = { ...events[idx], ...calEvent };
    } else {
      events.unshift(calEvent);
    }
    localStorage.setItem(KEYS.calendarEvents, JSON.stringify(events));
    window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "calendar" } }));
    try {
      const ch = new BroadcastChannel("sumios-data-sync");
      ch.postMessage({ scope: "calendar", ts: Date.now() });
      ch.close();
    } catch {}
    if (activity.dueDate) {
      void fetch("/api/calendar/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: calEvent.title,
          clientName: calEvent.clientName,
          category: calEvent.type,
          startAt: `${activity.dueDate}T${calEvent.time}:00`,
          status: activity.status === "completed" ? "completed" : "scheduled",
          notes: calEvent.notes,
        }),
      }).catch(() => {});
    }
  } catch {}
}

export function upsertCrmActivity(
  activity: Omit<CrmActivity, "id" | "createdAt"> & { id?: string },
  calendarMeta?: { clientName?: string; leadTitle?: string }
): CrmActivity {
  const all = loadCrmActivities();
  const nowIso = new Date().toISOString();
  if (activity.id) {
    const idx = all.findIndex((a) => a.id === activity.id);
    if (idx >= 0) {
      const updated = { ...all[idx], ...activity };
      all[idx] = updated;
      writeStore(KEYS.activities, all);
      syncActivityToCalendar(updated, calendarMeta);
      return updated;
    }
  }
  const created: CrmActivity = {
    ...activity,
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowIso,
  };
  writeStore(KEYS.activities, [created, ...all]);
  syncActivityToCalendar(created, calendarMeta);
  return created;
}

export function isActivityOverdue(activity: CrmActivity): boolean {
  if (activity.status === "completed") return false;
  if (!activity.dueDate) return false;
  const time = activity.dueTime || "23:59";
  const targetMs = new Date(`${activity.dueDate}T${time}:00`).getTime();
  return Number.isFinite(targetMs) && targetMs < Date.now();
}

// ─── Timeline (Histórico Cronológico e Filtrável) ────────────────────────────
export function loadCrmTimeline(leadId?: string): CrmTimelineEvent[] {
  const all = readStore<CrmTimelineEvent[]>(KEYS.timeline, []);
  const filtered = leadId ? all.filter((e) => e.leadId === leadId) : all;
  return [...filtered].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function appendCrmTimelineEvent(
  event: Omit<CrmTimelineEvent, "id" | "createdAt">
): CrmTimelineEvent {
  const all = readStore<CrmTimelineEvent[]>(KEYS.timeline, []);
  const mentionMatches = event.content.match(/@[a-zA-ZÀ-ÿ0-9_.-]+/g) || [];
  const created: CrmTimelineEvent = {
    ...event,
    mentions: event.mentions || Array.from(new Set(mentionMatches)),
    id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  writeStore(KEYS.timeline, [created, ...all]);
  return created;
}

// ─── Negócios / Oportunidades Vinculados ─────────────────────────────────────
export function loadCrmDeals(leadId?: string): CrmDeal[] {
  const all = readStore<CrmDeal[]>(KEYS.deals, []);
  return leadId ? all.filter((d) => d.leadId === leadId) : all;
}

async function persistCrmDealToPostgres(deal: CrmDeal) {
  if (typeof window === "undefined") return;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(deal.leadId || "")
  );
  if (!isUuid) return;
  const orgId = window.localStorage.getItem("__sumios_active_org_id");
  if (!orgId) return;
  try {
    const supabase = createSupabaseBrowserClient();
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id || null;
    if (!userId) return;
    const statusMap: Record<string, string> = {
      won: "won",
      lost: "lost",
      open: "open",
    };
    const dbStatus = statusMap[String(deal.status || "open")] || "open";
    const amountCents = Math.max(0, Math.round(Number(deal.amount || 0) * 100));
    await supabase.from("crm_deals").insert({
      organization_id: orgId,
      lead_id: deal.leadId,
      owner_id: userId,
      title: deal.title || "Oportunidade",
      amount_cents: amountCents,
      stage_name: deal.stageName || "Proposta",
      status: dbStatus,
      won_at: dbStatus === "won" ? new Date().toISOString() : null,
      lost_at: dbStatus === "lost" ? new Date().toISOString() : null,
      loss_reason: dbStatus === "lost" ? "Perdido na ficha do lead" : "",
    });
  } catch {}
}

export function upsertCrmDeal(
  deal: Omit<CrmDeal, "id" | "createdAt" | "updatedAt"> & { id?: string }
): CrmDeal {
  const all = loadCrmDeals();
  const nowIso = new Date().toISOString();
  if (deal.id) {
    const idx = all.findIndex((d) => d.id === deal.id);
    if (idx >= 0) {
      const updated = { ...all[idx], ...deal, updatedAt: nowIso };
      all[idx] = updated;
      writeStore(KEYS.deals, all);
      void persistCrmDealToPostgres(updated);
      return updated;
    }
  }
  const created: CrmDeal = {
    ...deal,
    id: `deal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  writeStore(KEYS.deals, [created, ...all]);
  void persistCrmDealToPostgres(created);
  return created;
}

// ─── Regras de Deduplicação, Validação Progressiva e LGPD ────────────────────
export function normalizePhoneDigits(phone?: string): string {
  return (phone || "").replace(/\D/g, "");
}

export function findDuplicateLead(
  leads: Lead[],
  params: { email?: string; phone?: string; excludeLeadId?: string }
): Lead | null {
  const targetEmail = (params.email || "").trim().toLowerCase();
  const targetDigits = normalizePhoneDigits(params.phone);
  const targetSuffix = targetDigits.length >= 8 ? targetDigits.slice(-8) : "";

  for (const l of leads) {
    if (params.excludeLeadId && l.id === params.excludeLeadId) continue;
    const lEmail = (l.email || "").trim().toLowerCase();
    if (targetEmail && lEmail && targetEmail === lEmail) return l;

    const lDigits = normalizePhoneDigits(l.phone);
    if (targetSuffix && lDigits.length >= 8 && lDigits.slice(-8) === targetSuffix) {
      return l;
    }
  }
  return null;
}

export function canSendAutomatedCommunication(lead: Partial<Lead>): {
  allowed: boolean;
  reason?: string;
} {
  if (lead.doNotDisturb) {
    return {
      allowed: false,
      reason: "Bloqueado: flag 'Não perturbe' (DNC) ativa neste contato.",
    };
  }
  if (!lead.optIn) {
    return {
      allowed: false,
      reason: "Bloqueado: contato sem opt-in de comunicação registrado.",
    };
  }
  return { allowed: true };
}

export function validateLeadProgressive(params: {
  title: string;
  clientName: string;
  leadStatus: string;
  diagnosticPain?: string;
  diagnosticBudget?: string;
  diagnosticDeadline?: string;
  discardReason?: string;
  isConversionColumn?: boolean;
}): { valid: boolean; step?: number; error?: string } {
  if (!params.clientName.trim()) {
    return { valid: false, step: 1, error: "Informe o nome completo do contato (Passo 1)." };
  }
  if (!params.title.trim()) {
    return { valid: false, step: 1, error: "Informe o título da oportunidade/projeto (Passo 1)." };
  }

  const requiresDiagnostic =
    params.leadStatus === "qualificado" || Boolean(params.isConversionColumn);
  if (requiresDiagnostic) {
    if (
      !params.diagnosticPain?.trim() ||
      !params.diagnosticBudget?.trim() ||
      !params.diagnosticDeadline?.trim()
    ) {
      return {
        valid: false,
        step: 4,
        error:
          "Para avançar para Qualificado ou Conversão, preencha Dor Principal, Orçamento Estimado e Prazo no Diagnóstico (Passo 4).",
      };
    }
  }

  if (params.leadStatus === "descartado" && !params.discardReason?.trim()) {
    return {
      valid: false,
      step: 4,
      error: "Selecione o motivo de descarte/perda ao descartar o lead (Passo 4).",
    };
  }

  return { valid: true };
}
