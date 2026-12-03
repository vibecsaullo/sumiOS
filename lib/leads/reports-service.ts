import type { OrgContext } from "@/lib/supabase/org";
import type {
  ChannelPerformanceRow,
  CrmReportResult,
  DrillDownItem,
  FunnelStageStep,
  KpiMetric,
  LossReasonRow,
  SellerRankingRow,
} from "./reports-engine";
import {
  getStrictPeriodBounds,
  validateReportPeriodInput,
  type ReportPeriodMode,
} from "./report-period";

export const REPORT_SCHEMA_VERSION = 1;

export interface ServerReportQuery {
  mode: ReportPeriodMode;
  year: number;
  month: number; // 0-11
  ownerId: string; // "all" | "__unassigned__" | uuid
  funnel: string; // "all" | funnel name
  channel: string; // "all" | normalized channel key
  forceRecalculate?: boolean;
}

export function buildFiltersHash(query: Pick<ServerReportQuery, "ownerId" | "funnel" | "channel">): string {
  if (query.ownerId === "all" && query.funnel === "all" && query.channel === "all") {
    return "global";
  }
  return `owner=${query.ownerId}|funnel=${query.funnel}|channel=${query.channel}`;
}

export const CHANNEL_DISPLAY_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  indicacao: "Indicação",
  trafego_pago: "Tráfego Pago",
  organico: "Orgânico",
  outbound: "Outbound",
  site: "Site",
  nao_informado: "Não informado",
};

export function normalizeChannelKey(raw?: string | null): string {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return "nao_informado";
  if (s === "whatsapp" || s === "wpp" || s === "zap") return "whatsapp";
  if (s === "instagram" || s === "ig" || s === "insta") return "instagram";
  if (s.includes("indic")) return "indicacao";
  if (s.includes("trafego") || s.includes("tráfego") || s.includes("pago") || s.includes("ads")) {
    return "trafego_pago";
  }
  if (s.includes("organ")) return "organico";
  if (s.includes("outbound") || s.includes("prospec")) return "outbound";
  if (s.includes("site") || s.includes("web") || s.includes("landing")) return "site";
  return s.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "nao_informado";
}

export function getChannelDisplayLabel(normKey: string): string {
  if (CHANNEL_DISPLAY_LABELS[normKey]) return CHANNEL_DISPLAY_LABELS[normKey];
  return normKey
    .split("_")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function parseDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function inRange(d: Date | null, start: Date, end: Date): boolean {
  if (!d) return false;
  const ms = d.getTime();
  return ms >= start.getTime() && ms <= end.getTime();
}

function calcDelta(current: number, previous: number): { deltaPct: number | null; isNew: boolean } {
  if (previous === 0) {
    if (current === 0) return { deltaPct: 0, isNew: false };
    return { deltaPct: null, isNew: true };
  }
  return {
    deltaPct: Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1)),
    isNew: false,
  };
}

function normalizePhoneDigits(phone?: string | null): string {
  return (phone || "").replace(/\D/g, "");
}

function contactDedupeKey(lead: any): string {
  const email = (lead.email || "").trim().toLowerCase();
  if (email) return `email:${email}`;
  const digits = normalizePhoneDigits(lead.phone);
  if (digits.length >= 8) return `phone:${digits.slice(-8)}`;
  return `id:${lead.id}`;
}

function defaultStageProbability(stageTitle: string, rawProb?: number | null): number {
  if (typeof rawProb === "number" && Number.isFinite(rawProb) && rawProb > 0) {
    return rawProb > 1 ? rawProb / 100 : rawProb;
  }
  const s = (stageTitle || "").toLowerCase();
  if (s.includes("fech") || s.includes("ganh")) return 0.9;
  if (s.includes("negoc")) return 0.75;
  if (s.includes("propost")) return 0.6;
  if (s.includes("qualif")) return 0.45;
  if (s.includes("contat") || s.includes("convers")) return 0.25;
  return 0.35;
}

export async function generateServerCrmReport(
  ctx: OrgContext,
  query: ServerReportQuery
): Promise<
  | { ok: true; report: CrmReportResult }
  | { ok: false; status: number; error: string }
> {
  const validation = validateReportPeriodInput({
    mode: query.mode,
    year: query.year,
    month: query.month,
  });
  if (!validation.ok) {
    return validation;
  }

  const bounds = getStrictPeriodBounds({
    mode: query.mode,
    year: query.year,
    month: query.month,
  });

  const filtersHash = buildFiltersHash(query);

  // Leitura híbrida: meses encerrados são lidos do snapshot congelado (exceto recálculo manual)
  if (query.mode === "month" && bounds.consolidationStatus === "closed" && !query.forceRecalculate) {
    try {
      const { data: snap } = await ctx.admin
        .from("monthly_report_snapshots")
        .select("metrics_payload, generated_at, recalculated_at, schema_version")
        .eq("organization_id", ctx.organizationId)
        .eq("year_month", bounds.yearMonth)
        .eq("filters_hash", filtersHash)
        .eq("schema_version", REPORT_SCHEMA_VERSION)
        .maybeSingle();

      if (snap?.metrics_payload) {
        return {
          ok: true,
          report: {
            ...(snap.metrics_payload as CrmReportResult),
            snapshotMeta: {
              fromSnapshot: true,
              generatedAt: snap.generated_at,
              recalculatedAt: snap.recalculated_at,
              schemaVersion: snap.schema_version,
            },
          },
        };
      }
    } catch {}
  }

  // Carregar dados transacionais da organização (respeitando soft delete deleted_at is null)
  const [
    leadsRes,
    colsRes,
    dealsRes,
    actRes,
    histRes,
    goalsRes,
    membersRes,
  ] = await Promise.all([
    ctx.admin
      .from("leads")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null),
    ctx.admin
      .from("lead_columns")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    ctx.admin
      .from("crm_deals")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null),
    ctx.admin
      .from("crm_activities")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null),
    ctx.admin
      .from("deal_stage_history")
      .select("*")
      .eq("organization_id", ctx.organizationId),
    ctx.admin
      .from("monthly_goals")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("year_month", bounds.yearMonth),
    ctx.admin
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", ctx.organizationId),
  ]);

  const leads = (leadsRes.data || []) as any[];
  const columns = (colsRes.data || []) as any[];
  const explicitDeals = (dealsRes.data || []) as any[];
  const activities = (actRes.data || []) as any[];
  const stageHistory = (histRes.data || []) as any[];
  const goals = (goalsRes.data || []) as any[];

  // Resolver nomes canônicos de usuários por owner_id
  const memberIds = Array.from(
    new Set([
      ...(membersRes.data || []).map((m: any) => m.user_id),
      ...leads.map((l) => l.owner_id || l.assigned_to).filter(Boolean),
      ...explicitDeals.map((d) => d.owner_id).filter(Boolean),
    ])
  ).filter((id): id is string => typeof id === "string" && id.length > 0);

  const ownerNameMap = new Map<string, string>();
  if (memberIds.length > 0) {
    const { data: profs } = await ctx.admin
      .from("profiles")
      .select("id, full_name, email")
      .in("id", memberIds);
    for (const p of profs || []) {
      ownerNameMap.set(
        p.id,
        (p.full_name || "").trim() || (p.email || "").split("@")[0] || "Operador"
      );
    }
  }

  const getCanonicalOwner = (ownerId?: string | null): { id: string; name: string } => {
    if (!ownerId) return { id: "__unassigned__", name: "Não atribuído" };
    return {
      id: ownerId,
      name: ownerNameMap.get(ownerId) || "Operador",
    };
  };

  const colMap = new Map<string, any>(columns.map((c) => [c.id, c]));
  const closedCol =
    columns.find((c) => {
      const t = (c.title || "").toLowerCase();
      return c.id === "fechou" || t.includes("fech") || t.includes("ganh");
    }) || null;
  const lostCol = columns.find((c) => {
    const t = (c.title || "").toLowerCase();
    return t.includes("perd") || t.includes("descart");
  });

  // Normalizar leads
  const normLeads = leads.map((l) => {
    const owner = getCanonicalOwner(l.owner_id || l.assigned_to);
    const channelKey =
      (l.origin_channel_norm && l.origin_channel_norm !== "nao_informado"
        ? l.origin_channel_norm
        : normalizeChannelKey(l.utm_source || l.attribution_channel || l.source)) ||
      "nao_informado";
    const amountCents =
      typeof l.amount_cents === "number" && Number.isFinite(l.amount_cents)
        ? l.amount_cents
        : Math.round(Number(l.value || 0) * 100);
    return {
      ...l,
      _ownerId: owner.id,
      _ownerName: owner.name,
      _channelKey: channelKey,
      _channelLabel: getChannelDisplayLabel(channelKey),
      _amountCents: amountCents,
      _createdAt: parseDate(l.created_at) || new Date(),
      _wonAt: parseDate(l.won_at),
      _lostAt: parseDate(l.lost_at),
      _qualifiedAt: parseDate(l.qualified_at),
      _discardedAt: parseDate(l.discarded_at),
      _firstContactAt: parseDate(l.first_contact_at),
    };
  });

  const leadById = new Map(normLeads.map((l) => [l.id, l]));

  // Construir lista unificada de negócios (crm_deals + leads sem crm_deal explícito)
  const leadsWithDeal = new Set(explicitDeals.map((d) => d.lead_id).filter(Boolean));
  const syntheticDeals = normLeads
    .filter((l) => !leadsWithDeal.has(l.id))
    .map((l) => {
      const col = colMap.get(l.column_id);
      const colTitleLower = (col?.title || "").toLowerCase();
      const isNurtureOrOpen =
        colTitleLower.includes("nutri") ||
        colTitleLower.includes("prospec") ||
        colTitleLower.includes("convers") ||
        colTitleLower.includes("demo") ||
        colTitleLower.includes("propost") ||
        colTitleLower.includes("reuni");
      const isLost =
        Boolean(l._lostAt) ||
        l.lead_status === "descartado" ||
        (lostCol && l.column_id === lostCol.id);
      const isWon =
        !isLost &&
        !isNurtureOrOpen &&
        (Boolean(l._wonAt) || (closedCol && l.column_id === closedCol.id) || l.column_id === "fechou");
      const status: "open" | "won" | "lost" = isWon ? "won" : isLost ? "lost" : "open";
      const stageName = col?.title || "Chegou";
      return {
        id: `lead-deal-${l.id}`,
        lead_id: l.id,
        title: l.title || l.client_name || "Oportunidade",
        funnel_name: "Funil Principal",
        stage_name: stageName,
        stage_probability: defaultStageProbability(stageName, col?.stage_probability),
        status,
        loss_reason: l.loss_reason || l.discard_reason || "",
        _ownerId: l._ownerId,
        _ownerName: l._ownerName,
        _channelKey: l._channelKey,
        _channelLabel: l._channelLabel,
        _amountCents: l._amountCents,
        _createdAt: l._createdAt,
        _wonAt: isWon ? l._wonAt || parseDate(l.updated_at) : null,
        _lostAt: isLost ? l._lostAt || l._discardedAt || parseDate(l.updated_at) : null,
      };
    });

  const normDeals = [
    ...explicitDeals.map((d) => {
      const linkedLead = d.lead_id ? leadById.get(d.lead_id) : null;
      const owner = getCanonicalOwner(d.owner_id || linkedLead?.owner_id || linkedLead?.assigned_to);
      const channelKey = linkedLead?._channelKey || "nao_informado";
      return {
        ...d,
        _ownerId: owner.id,
        _ownerName: owner.name,
        _channelKey: channelKey,
        _channelLabel: getChannelDisplayLabel(channelKey),
        _amountCents: Number(d.amount_cents || 0),
        _createdAt: parseDate(d.created_at) || new Date(),
        _wonAt: parseDate(d.won_at),
        _lostAt: parseDate(d.lost_at),
        stage_probability: defaultStageProbability(d.stage_name, d.stage_probability),
      };
    }),
    ...syntheticDeals,
  ];

  // Opções dinâmicas de filtro
  const availableOwnersMap = new Map<string, string>();
  for (const l of normLeads) availableOwnersMap.set(l._ownerId, l._ownerName);
  for (const d of normDeals) availableOwnersMap.set(d._ownerId, d._ownerName);
  const availableOwners = Array.from(availableOwnersMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const availableChannelsMap = new Map<string, string>();
  for (const l of normLeads) availableChannelsMap.set(l._channelKey, l._channelLabel);
  const availableChannels = Array.from(availableChannelsMap.entries())
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  const availableFunnels = Array.from(
    new Set([
      "Funil Principal",
      ...normDeals.map((d) => (d.funnel_name || "").trim()).filter(Boolean),
    ])
  ).sort();

  // Escopo filtrado
  const scopedLeads = normLeads.filter((l) => {
    if (query.ownerId !== "all" && l._ownerId !== query.ownerId) return false;
    if (query.channel !== "all" && l._channelKey !== query.channel) return false;
    return true;
  });
  const scopedLeadIds = new Set(scopedLeads.map((l) => l.id));

  const scopedDeals = normDeals.filter((d) => {
    if (query.ownerId !== "all" && d._ownerId !== query.ownerId) return false;
    if (query.channel !== "all" && d._channelKey !== query.channel) return false;
    if (query.funnel !== "all" && (d.funnel_name || "Funil Principal") !== query.funnel) {
      return false;
    }
    return true;
  });

  const scopedActivities = activities.filter((a) => scopedLeadIds.has(a.lead_id));

  const toLeadItem = (l: any, statusLabel?: string): DrillDownItem => ({
    id: l.id,
    kind: "lead",
    title: l.title || l.client_name || "Lead",
    subtitle: `${l.client_name || "Sem empresa"} · ${l._channelLabel}`,
    value: Math.round(l._amountCents / 100),
    date: l._createdAt.toLocaleDateString("pt-BR"),
    owner: l._ownerName,
    statusLabel: statusLabel || colMap.get(l.column_id)?.title || l.lead_status,
  });

  const toDealItem = (d: any, dt?: Date | null): DrillDownItem => ({
    id: d.id,
    kind: "deal",
    title: d.title,
    subtitle: `${d.funnel_name || "Funil Principal"} · ${d.stage_name}`,
    value: Math.round(d._amountCents / 100),
    date: (dt || d._createdAt).toLocaleDateString("pt-BR"),
    owner: d._ownerName,
    statusLabel: d.status === "won" ? "Ganho" : d.status === "lost" ? "Perdido" : "Aberto",
  });

  // ─── BLOCO 1: FINANCEIRO E RECEITA (centavos) ───────────────────────────────
  const wonDealsCur = scopedDeals.filter(
    (d) => d.status === "won" && inRange(d._wonAt, bounds.start, bounds.end)
  );
  const wonDealsPrev = scopedDeals.filter(
    (d) => d.status === "won" && inRange(d._wonAt, bounds.prevStart, bounds.prevEnd)
  );
  const closedRevCentsCur = wonDealsCur.reduce((acc, d) => acc + d._amountCents, 0);
  const closedRevCentsPrev = wonDealsPrev.reduce((acc, d) => acc + d._amountCents, 0);

  const lostDealsCur = scopedDeals.filter(
    (d) => d.status === "lost" && inRange(d._lostAt, bounds.start, bounds.end)
  );
  const lostDealsPrev = scopedDeals.filter(
    (d) => d.status === "lost" && inRange(d._lostAt, bounds.prevStart, bounds.prevEnd)
  );
  const lostRevCentsCur = lostDealsCur.reduce((acc, d) => acc + d._amountCents, 0);
  const lostRevCentsPrev = lostDealsPrev.reduce((acc, d) => acc + d._amountCents, 0);

  const openDeals = scopedDeals.filter((d) => d.status === "open");
  const openPipeCents = openDeals.reduce((acc, d) => acc + d._amountCents, 0);
  const forecastCents = openDeals.reduce(
    (acc, d) => acc + Math.round(d._amountCents * d.stage_probability),
    0
  );

  const avgTicketCentsCur =
    wonDealsCur.length > 0 ? Math.round(closedRevCentsCur / wonDealsCur.length) : 0;
  const avgTicketCentsPrev =
    wonDealsPrev.length > 0 ? Math.round(closedRevCentsPrev / wonDealsPrev.length) : 0;

  // Meta versionada do mês (prioriza monthly_goals; fallback para profiles.monthly_goal do Financeiro)
  const matchingGoal =
    goals.find(
      (g) =>
        (query.ownerId === "all" ? g.owner_id === null : g.owner_id === query.ownerId) &&
        (query.funnel === "all" ? g.pipeline_id === "" : g.pipeline_id === query.funnel)
    ) || goals.find((g) => g.owner_id === null && g.pipeline_id === "");

  let monthlyGoal = 20000;
  if (matchingGoal) {
    monthlyGoal = Math.round(Number(matchingGoal.target_amount_cents || 0) / 100);
  } else {
    try {
      const { data: userProf } = await ctx.admin
        .from("profiles")
        .select("monthly_goal")
        .eq("id", ctx.userId)
        .maybeSingle();
      if (typeof userProf?.monthly_goal === "number" && userProf.monthly_goal > 0) {
        monthlyGoal = Math.round(userProf.monthly_goal);
      }
    } catch {}
  }

  const closedRevenueBRL = Math.round(closedRevCentsCur / 100);
  const closedRevenuePrevBRL = Math.round(closedRevCentsPrev / 100);
  const goalAttainmentPct =
    monthlyGoal > 0 ? Number(((closedRevenueBRL / monthlyGoal) * 100).toFixed(1)) : 0;

  const mkMetric = (
    value: number,
    prevValue: number,
    items: DrillDownItem[]
  ): KpiMetric => {
    const d = calcDelta(value, prevValue);
    return { value, prevValue, deltaPct: d.deltaPct, isNew: d.isNew, items };
  };

  // ─── BLOCO 2: VENDAS E NEGÓCIOS ─────────────────────────────────────────────
  const newDealsCur = scopedDeals.filter((d) => inRange(d._createdAt, bounds.start, bounds.end));
  const newDealsPrev = scopedDeals.filter((d) => inRange(d._createdAt, bounds.prevStart, bounds.prevEnd));

  const cycleDays = (arr: any[]) => {
    if (arr.length === 0) return 0;
    const total = arr.reduce((acc, d) => {
      const endMs = (d._wonAt || d._createdAt).getTime();
      const diff = Math.max(0, (endMs - d._createdAt.getTime()) / (1000 * 60 * 60 * 24));
      return acc + diff;
    }, 0);
    return Number((total / arr.length).toFixed(1));
  };

  // ─── BLOCO 3: LEADS E CONTATOS ──────────────────────────────────────────────
  const leadsArrivedCur = scopedLeads.filter((l) => inRange(l._createdAt, bounds.start, bounds.end));
  const leadsArrivedPrev = scopedLeads.filter((l) => inRange(l._createdAt, bounds.prevStart, bounds.prevEnd));

  const uniqueNewCur = Array.from(
    new Map(leadsArrivedCur.map((l) => [contactDedupeKey(l), l])).values()
  );
  const uniqueNewPrev = Array.from(
    new Map(leadsArrivedPrev.map((l) => [contactDedupeKey(l), l])).values()
  );

  const activeContacts = Array.from(
    new Map(
      scopedLeads
        .filter((l) => l.lead_status !== "descartado")
        .map((l) => [contactDedupeKey(l), l])
    ).values()
  );

  const sqlCur = scopedLeads.filter((l) =>
    inRange(l._qualifiedAt, bounds.start, bounds.end)
  );
  const sqlPrev = scopedLeads.filter((l) =>
    inRange(l._qualifiedAt, bounds.prevStart, bounds.prevEnd)
  );

  const discardedCur = scopedLeads.filter((l) =>
    inRange(l._discardedAt, bounds.start, bounds.end)
  );
  const discardedPrev = scopedLeads.filter((l) =>
    inRange(l._discardedAt, bounds.prevStart, bounds.prevEnd)
  );

  // ─── BLOCO 4: FUNIL POR COORTE DO PERÍODO + MOTIVOS DE PERDA ─────────────────
  const historyByEntity = new Map<string, Set<string>>();
  for (const h of stageHistory) {
    if (!historyByEntity.has(h.entity_id)) historyByEntity.set(h.entity_id, new Set());
    historyByEntity.get(h.entity_id)!.add((h.to_stage || "").toLowerCase());
  }

  const cohortLeads = leadsArrivedCur; // Coorte estrito do período selecionado
  const stageOrderMap = new Map(columns.map((c, idx) => [c.id, idx]));

  const funnelSteps: FunnelStageStep[] = columns.map((col, idx) => {
    const colTitleLower = (col.title || "").toLowerCase();
    const reached = cohortLeads.filter((l) => {
      if (idx === 0) return true; // Topo do funil = todos da coorte do período
      const curOrder = stageOrderMap.get(l.column_id);
      if (typeof curOrder === "number" && curOrder >= idx) return true;
      const hist = historyByEntity.get(l.id);
      if (hist && (hist.has(col.id.toLowerCase()) || hist.has(colTitleLower))) return true;
      return false;
    });
    return {
      stage: col.title,
      count: reached.length,
      conversionFromPrevPct: 100,
      items: reached.map((l) => toLeadItem(l, col.title)),
    };
  });

  for (let i = 1; i < funnelSteps.length; i++) {
    const prev = funnelSteps[i - 1].count;
    funnelSteps[i].conversionFromPrevPct =
      prev > 0 ? Number(((funnelSteps[i].count / prev) * 100).toFixed(1)) : 0;
  }

  const cohortWonCount = cohortLeads.filter((l) => {
    const deal = scopedDeals.find((d) => d.lead_id === l.id);
    return deal?.status === "won" || (closedCol && l.column_id === closedCol.id);
  }).length;
  const overallConvCur =
    cohortLeads.length > 0
      ? Number(((cohortWonCount / cohortLeads.length) * 100).toFixed(1))
      : 0;
  const cohortPrevWon = leadsArrivedPrev.filter((l) => {
    const deal = scopedDeals.find((d) => d.lead_id === l.id);
    return deal?.status === "won" || (closedCol && l.column_id === closedCol.id);
  }).length;
  const overallConvPrev =
    leadsArrivedPrev.length > 0
      ? Number(((cohortPrevWon / leadsArrivedPrev.length) * 100).toFixed(1))
      : 0;

  // Motivos de perda/descarte no período
  const lossBuckets = new Map<string, { count: number; lostCents: number; items: DrillDownItem[] }>();
  for (const d of lostDealsCur) {
    const reason = (d.loss_reason || "").trim() || "Não informado";
    const cur = lossBuckets.get(reason) || { count: 0, lostCents: 0, items: [] };
    cur.count += 1;
    cur.lostCents += d._amountCents;
    cur.items.push(toDealItem(d, d._lostAt));
    lossBuckets.set(reason, cur);
  }
  const lossReasons: LossReasonRow[] = Array.from(lossBuckets.entries())
    .map(([reason, data]) => ({
      reason,
      count: data.count,
      lostValue: Math.round(data.lostCents / 100),
      items: data.items,
    }))
    .sort((a, b) => b.count - a.count);

  // ─── BLOCO 5: CANAL, RANKING POR OWNER_ID, ATIVIDADES E SLA ─────────────────
  const channelMap = new Map<string, { label: string; leads: number; won: number; revCents: number }>();
  for (const l of leadsArrivedCur) {
    const cur = channelMap.get(l._channelKey) || {
      label: l._channelLabel,
      leads: 0,
      won: 0,
      revCents: 0,
    };
    cur.leads += 1;
    channelMap.set(l._channelKey, cur);
  }
  for (const d of wonDealsCur) {
    const cur = channelMap.get(d._channelKey) || {
      label: d._channelLabel,
      leads: 0,
      won: 0,
      revCents: 0,
    };
    cur.won += 1;
    cur.revCents += d._amountCents;
    channelMap.set(d._channelKey, cur);
  }
  const channelPerformance: ChannelPerformanceRow[] = Array.from(channelMap.values())
    .map((v) => ({
      channel: v.label,
      leadsCount: v.leads,
      wonDealsCount: v.won,
      revenue: Math.round(v.revCents / 100),
      conversionPct: v.leads > 0 ? Number(((v.won / v.leads) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.leadsCount - a.leadsCount);

  const actCompletedCur = scopedActivities.filter(
    (a) => a.status === "completed" && inRange(parseDate(a.completed_at), bounds.start, bounds.end)
  );
  const actCompletedPrev = scopedActivities.filter(
    (a) => a.status === "completed" && inRange(parseDate(a.completed_at), bounds.prevStart, bounds.prevEnd)
  );

  const sellerMap = new Map<
    string,
    { name: string; leads: number; won: number; revCents: number; activities: number }
  >();
  for (const l of leadsArrivedCur) {
    const cur = sellerMap.get(l._ownerId) || {
      name: l._ownerName,
      leads: 0,
      won: 0,
      revCents: 0,
      activities: 0,
    };
    cur.leads += 1;
    sellerMap.set(l._ownerId, cur);
  }
  for (const d of wonDealsCur) {
    const cur = sellerMap.get(d._ownerId) || {
      name: d._ownerName,
      leads: 0,
      won: 0,
      revCents: 0,
      activities: 0,
    };
    cur.won += 1;
    cur.revCents += d._amountCents;
    sellerMap.set(d._ownerId, cur);
  }
  for (const a of actCompletedCur) {
    const l = leadById.get(a.lead_id);
    if (!l) continue;
    const cur = sellerMap.get(l._ownerId) || {
      name: l._ownerName,
      leads: 0,
      won: 0,
      revCents: 0,
      activities: 0,
    };
    cur.activities += 1;
    sellerMap.set(l._ownerId, cur);
  }
  const sellerRanking: SellerRankingRow[] = Array.from(sellerMap.values())
    .map((v) => ({
      owner: v.name,
      leadsCount: v.leads,
      wonDealsCount: v.won,
      revenue: Math.round(v.revCents / 100),
      conversionPct: v.leads > 0 ? Number(((v.won / v.leads) * 100).toFixed(1)) : 0,
      activitiesCompleted: v.activities,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.wonDealsCount - a.wonDealsCount);

  const calcSlaHours = (arr: any[]) => {
    const valid = arr.filter(
      (l) => l._firstContactAt && l._firstContactAt.getTime() >= l._createdAt.getTime()
    );
    if (valid.length === 0) return 0;
    const sum = valid.reduce(
      (acc, l) => acc + (l._firstContactAt.getTime() - l._createdAt.getTime()) / (1000 * 60 * 60),
      0
    );
    return Number((sum / valid.length).toFixed(1));
  };
  const slaLeadsCur = scopedLeads.filter((l) =>
    inRange(l._firstContactAt, bounds.start, bounds.end)
  );
  const slaLeadsPrev = scopedLeads.filter((l) =>
    inRange(l._firstContactAt, bounds.prevStart, bounds.prevEnd)
  );

  const reportPayload: CrmReportResult = {
      periodLabel: bounds.label,
      previousPeriodLabel: bounds.prevLabel,
      consolidationStatus: bounds.consolidationStatus,
      snapshotMeta: {
        fromSnapshot: false,
        schemaVersion: REPORT_SCHEMA_VERSION,
      },
      rangeStart: bounds.start,
      rangeEnd: bounds.end,
      closedRevenue: mkMetric(
        closedRevenueBRL,
        closedRevenuePrevBRL,
        wonDealsCur.map((d) => toDealItem(d, d._wonAt))
      ),
      monthlyGoal,
      goalAttainmentPct,
      averageTicket: mkMetric(
        Math.round(avgTicketCentsCur / 100),
        Math.round(avgTicketCentsPrev / 100),
        wonDealsCur.map((d) => toDealItem(d, d._wonAt))
      ),
      openPipeline: mkMetric(
        Math.round(openPipeCents / 100),
        Math.round(openPipeCents / 100),
        openDeals.map((d) => toDealItem(d, d._createdAt))
      ),
      forecastRevenue: mkMetric(
        Math.round(forecastCents / 100),
        Math.round(forecastCents / 100),
        openDeals.map((d) => toDealItem(d, d._createdAt))
      ),
      lostRevenue: mkMetric(
        Math.round(lostRevCentsCur / 100),
        Math.round(lostRevCentsPrev / 100),
        lostDealsCur.map((d) => toDealItem(d, d._lostAt))
      ),
      wonCount: mkMetric(
        wonDealsCur.length,
        wonDealsPrev.length,
        wonDealsCur.map((d) => toDealItem(d, d._wonAt))
      ),
      lostCount: mkMetric(
        lostDealsCur.length,
        lostDealsPrev.length,
        lostDealsCur.map((d) => toDealItem(d, d._lostAt))
      ),
      newDealsCount: mkMetric(
        newDealsCur.length,
        newDealsPrev.length,
        newDealsCur.map((d) => toDealItem(d, d._createdAt))
      ),
      avgSalesCycleDays: mkMetric(
        cycleDays(wonDealsCur),
        cycleDays(wonDealsPrev),
        wonDealsCur.map((d) => toDealItem(d, d._wonAt))
      ),
      leadsArrived: mkMetric(
        leadsArrivedCur.length,
        leadsArrivedPrev.length,
        leadsArrivedCur.map((l) => toLeadItem(l))
      ),
      newContacts: mkMetric(
        uniqueNewCur.length,
        uniqueNewPrev.length,
        uniqueNewCur.map((l) => toLeadItem(l))
      ),
      activeContactsTotal: mkMetric(
        activeContacts.length,
        activeContacts.length,
        activeContacts.map((l) => toLeadItem(l, "Ativo"))
      ),
      qualifiedLeadsSql: mkMetric(
        sqlCur.length,
        sqlPrev.length,
        sqlCur.map((l) => toLeadItem(l, "Qualificado"))
      ),
      discardedLeads: mkMetric(
        discardedCur.length,
        discardedPrev.length,
        discardedCur.map((l) => toLeadItem(l, "Descartado"))
      ),
      overallConversionPct: mkMetric(
        overallConvCur,
        overallConvPrev,
        wonDealsCur.map((d) => toDealItem(d, d._wonAt))
      ),
      funnelSteps,
      lossReasons,
      channelPerformance,
      sellerRanking,
      activitiesCompleted: mkMetric(
        actCompletedCur.length,
        actCompletedPrev.length,
        actCompletedCur.map((a) => {
          const l = leadById.get(a.lead_id);
          return {
            id: a.id,
            kind: "activity" as const,
            title: a.title || a.activity_type,
            subtitle: l?.client_name || "Lead",
            date: parseDate(a.completed_at)?.toLocaleDateString("pt-BR") || "",
            owner: l?._ownerName || "Não atribuído",
            statusLabel: "Concluída",
          };
        })
      ),
      avgFirstResponseHours: mkMetric(
        calcSlaHours(slaLeadsCur),
        calcSlaHours(slaLeadsPrev),
        slaLeadsCur.map((l) => toLeadItem(l, "1º Contato"))
      ),
      availableOwners: availableOwners.map((o) => o.name),
      availableOwnerOptions: availableOwners,
      availableFunnels,
      availableChannels: availableChannels.map((c) => c.label),
      availableChannelOptions: availableChannels,
  };

  // Congelar snapshot automaticamente ao ler mês fechado (ou ao recalcular manualmente)
  if (query.mode === "month" && bounds.consolidationStatus === "closed") {
    try {
      const nowIso = new Date().toISOString();
      const upsertRow: any = {
        organization_id: ctx.organizationId,
        year_month: bounds.yearMonth,
        filters_hash: filtersHash,
        status: "closed",
        metrics_payload: reportPayload,
        generated_at: nowIso,
        schema_version: REPORT_SCHEMA_VERSION,
      };
      if (query.forceRecalculate) {
        upsertRow.recalculated_by = ctx.userId;
        upsertRow.recalculated_at = nowIso;
      }
      await ctx.admin
        .from("monthly_report_snapshots")
        .upsert(upsertRow, { onConflict: "organization_id,year_month,filters_hash" });

      reportPayload.snapshotMeta = {
        fromSnapshot: true,
        generatedAt: nowIso,
        recalculatedAt: query.forceRecalculate ? nowIso : null,
        schemaVersion: REPORT_SCHEMA_VERSION,
      };
    } catch {}
  }

  return {
    ok: true,
    report: reportPayload,
  };
}
