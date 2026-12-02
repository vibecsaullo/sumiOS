import type {
  Column,
  CrmActivity,
  CrmDeal,
  CrmTimelineEvent,
  Lead,
} from "@/components/leads/types";
import { normalizePhoneDigits } from "./crm-store";

export type ReportPeriodMode = "month" | "last30";

export interface ReportFilters {
  mode: ReportPeriodMode;
  year: number; // e.g. 2026
  month: number; // 0-11
  owner: string; // "all" or owner name
  funnel: string; // "all" or funnel name
  channel: string; // "all" or channel/source
}

export interface DrillDownItem {
  id: string;
  kind: "lead" | "deal" | "activity";
  title: string;
  subtitle: string;
  value?: number;
  date?: string;
  owner?: string;
  statusLabel?: string;
}

export interface KpiMetric {
  value: number;
  prevValue: number;
  deltaPct: number | null; // null when prevValue === 0 and value === 0
  items: DrillDownItem[];
}

export interface FunnelStageStep {
  stage: string;
  count: number;
  conversionFromPrevPct: number;
  items: DrillDownItem[];
}

export interface LossReasonRow {
  reason: string;
  count: number;
  lostValue: number;
  items: DrillDownItem[];
}

export interface ChannelPerformanceRow {
  channel: string;
  leadsCount: number;
  wonDealsCount: number;
  revenue: number;
  conversionPct: number;
}

export interface SellerRankingRow {
  owner: string;
  leadsCount: number;
  wonDealsCount: number;
  revenue: number;
  conversionPct: number;
  activitiesCompleted: number;
}

export interface CrmReportResult {
  periodLabel: string;
  previousPeriodLabel: string;
  rangeStart: Date;
  rangeEnd: Date;
  // Bloco 1: Financeiro e Receita
  closedRevenue: KpiMetric;
  monthlyGoal: number;
  goalAttainmentPct: number;
  averageTicket: KpiMetric;
  openPipeline: KpiMetric;
  forecastRevenue: KpiMetric;
  lostRevenue: KpiMetric;
  // Bloco 2: Vendas e Negócios
  wonCount: KpiMetric;
  lostCount: KpiMetric;
  newDealsCount: KpiMetric;
  avgSalesCycleDays: KpiMetric;
  // Bloco 3: Leads e Contatos
  leadsArrived: KpiMetric;
  newContacts: KpiMetric;
  activeContactsTotal: KpiMetric;
  qualifiedLeadsSql: KpiMetric;
  discardedLeads: KpiMetric;
  // Bloco 4: Funil e Taxas de Conversão
  overallConversionPct: KpiMetric;
  funnelSteps: FunnelStageStep[];
  lossReasons: LossReasonRow[];
  // Bloco 5: Origem e Performance da Equipe
  channelPerformance: ChannelPerformanceRow[];
  sellerRanking: SellerRankingRow[];
  activitiesCompleted: KpiMetric;
  avgFirstResponseHours: KpiMetric;
  // Opções dinâmicas de filtros
  availableOwners: string[];
  availableFunnels: string[];
  availableChannels: string[];
}

export function getPeriodBounds(
  mode: ReportPeriodMode,
  year: number,
  month: number,
  now = new Date()
): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  label: string;
  prevLabel: string;
} {
  if (mode === "last30") {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - 29 * 24 * 60 * 60 * 1000);
    prevStart.setHours(0, 0, 0, 0);
    return {
      start,
      end,
      prevStart,
      prevEnd,
      label: "Últimos 30 dias",
      prevLabel: "30 dias anteriores",
    };
  }

  const start = new Date(year, month, 1, 0, 0, 0, 0);
  const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const prevMonthDate = new Date(year, month - 1, 1);
  const prevStart = new Date(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), 1, 0, 0, 0, 0);
  const prevEnd = new Date(prevMonthDate.getFullYear(), prevMonthDate.getMonth() + 1, 0, 23, 59, 59, 999);

  const fmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
  return {
    start,
    end,
    prevStart,
    prevEnd,
    label: fmt.format(start),
    prevLabel: fmt.format(prevStart),
  };
}

function parseLeadCreatedAt(lead: Lead): Date {
  if (lead.createdAt) {
    const d = new Date(lead.createdAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const match = lead.id?.match(/^lead-(\d{10,13})/);
  if (match) {
    const ts = Number(match[1]);
    if (Number.isFinite(ts)) return new Date(ts > 1e12 ? ts : ts * 1000);
  }
  return new Date();
}

function parseDateSafe(raw?: string): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function inRange(d: Date | null, start: Date, end: Date): boolean {
  if (!d) return false;
  const t = d.getTime();
  return t >= start.getTime() && t <= end.getTime();
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

function stageProbability(stageName: string): number {
  const s = (stageName || "").toLowerCase();
  if (s.includes("fech") || s.includes("ganh")) return 0.9;
  if (s.includes("negoc")) return 0.75;
  if (s.includes("propost")) return 0.6;
  if (s.includes("qualif")) return 0.45;
  if (s.includes("contat") || s.includes("convers")) return 0.25;
  return 0.35;
}

function getContactUniqueKey(lead: Lead): string {
  const email = (lead.email || "").trim().toLowerCase();
  if (email) return `email:${email}`;
  const digits = normalizePhoneDigits(lead.phone);
  if (digits.length >= 8) return `phone:${digits.slice(-8)}`;
  return `id:${lead.id}`;
}

function getLeadChannel(lead: Lead): string {
  return (
    (lead.utmSource || "").trim() ||
    (lead.attributionChannel || "").trim() ||
    (lead.source || "").trim() ||
    "Não informado"
  );
}

export function computeCrmReport(params: {
  leads: Lead[];
  columns: Column[];
  deals: CrmDeal[];
  activities: CrmActivity[];
  timeline: CrmTimelineEvent[];
  filters: ReportFilters;
  monthlyGoal: number;
  now?: Date;
}): CrmReportResult {
  const { leads, columns, deals, activities, timeline, filters, monthlyGoal, now } = params;
  const bounds = getPeriodBounds(filters.mode, filters.year, filters.month, now);

  // Opções disponíveis de filtros antes de recortar
  const availableOwners = Array.from(
    new Set(leads.map((l) => (l.ownerName || "").trim()).filter(Boolean))
  ).sort();
  const availableChannels = Array.from(
    new Set(leads.map((l) => getLeadChannel(l)).filter(Boolean))
  ).sort();
  const availableFunnels = Array.from(
    new Set([
      "Funil Principal",
      ...deals.map((d) => (d.funnelName || "").trim()).filter(Boolean),
    ])
  ).sort();

  const leadMap = new Map(leads.map((l) => [l.id, l]));

  // Leads filtrados por responsável e canal
  const scopedLeads = leads.filter((l) => {
    if (filters.owner !== "all" && (l.ownerName || "").trim() !== filters.owner) return false;
    if (filters.channel !== "all" && getLeadChannel(l) !== filters.channel) return false;
    return true;
  });
  const scopedLeadIds = new Set(scopedLeads.map((l) => l.id));

  // Unificar negócios explícitos (CrmDeal) + negócios implícitos de leads que não possuem CrmDeal cadastrado
  const leadsWithExplicitDeals = new Set(deals.map((d) => d.leadId));
  const colMap = new Map(columns.map((c) => [c.id, c]));

  const implicitDeals: CrmDeal[] = scopedLeads
    .filter((l) => !leadsWithExplicitDeals.has(l.id) && (l.value > 0 || l.leadStatus === "qualificado"))
    .map((l) => {
      const col = colMap.get(l.columnId);
      const colTitle = col?.title || "Funil";
      const isWon = /fechad|ganh|aprovad/i.test(colTitle);
      const isLost = l.leadStatus === "descartado" || /perdid|descart/i.test(colTitle);
      const created = parseLeadCreatedAt(l).toISOString();
      const updated = parseDateSafe(l.updatedAt)?.toISOString() || created;
      return {
        id: `implicit-${l.id}`,
        leadId: l.id,
        companyId: l.companyId,
        title: l.title,
        amount: l.value || 0,
        funnelName: "Funil Principal",
        stageName: colTitle,
        status: isWon ? "won" : isLost ? "lost" : "open",
        createdAt: created,
        updatedAt: updated,
      };
    });

  const allDeals = [...deals, ...implicitDeals].filter((d) => {
    if (!scopedLeadIds.has(d.leadId)) return false;
    if (filters.funnel !== "all" && (d.funnelName || "Funil Principal") !== filters.funnel) {
      return false;
    }
    return true;
  });

  // ── Separar eventos por datas de corte distintas ──
  // 1. Leads por data de criação
  const leadsInPeriod = scopedLeads.filter((l) =>
    inRange(parseLeadCreatedAt(l), bounds.start, bounds.end)
  );
  const leadsInPrev = scopedLeads.filter((l) =>
    inRange(parseLeadCreatedAt(l), bounds.prevStart, bounds.prevEnd)
  );

  // Contatos únicos no período vs base ativa
  const uniqueContactsMap = new Map<string, Lead>();
  for (const l of leadsInPeriod) {
    const k = getContactUniqueKey(l);
    if (!uniqueContactsMap.has(k)) uniqueContactsMap.set(k, l);
  }
  const prevUniqueContactsSet = new Set(leadsInPrev.map(getContactUniqueKey));

  const activeContactsMap = new Map<string, Lead>();
  for (const l of scopedLeads) {
    if (l.leadStatus === "descartado") continue;
    const k = getContactUniqueKey(l);
    if (!activeContactsMap.has(k)) activeContactsMap.set(k, l);
  }

  // 2. Negócios por data de fechamento (won / lost) e criação (open / novos)
  const wonInPeriod = allDeals.filter(
    (d) => d.status === "won" && inRange(parseDateSafe(d.updatedAt), bounds.start, bounds.end)
  );
  const wonInPrev = allDeals.filter(
    (d) => d.status === "won" && inRange(parseDateSafe(d.updatedAt), bounds.prevStart, bounds.prevEnd)
  );

  const lostInPeriod = allDeals.filter(
    (d) => d.status === "lost" && inRange(parseDateSafe(d.updatedAt), bounds.start, bounds.end)
  );
  const lostInPrev = allDeals.filter(
    (d) => d.status === "lost" && inRange(parseDateSafe(d.updatedAt), bounds.prevStart, bounds.prevEnd)
  );

  const newDealsInPeriod = allDeals.filter((d) =>
    inRange(parseDateSafe(d.createdAt), bounds.start, bounds.end)
  );
  const newDealsInPrev = allDeals.filter((d) =>
    inRange(parseDateSafe(d.createdAt), bounds.prevStart, bounds.prevEnd)
  );

  const openDeals = allDeals.filter((d) => d.status === "open");

  // Helpers de Drill-Down
  const leadToItem = (l: Lead): DrillDownItem => ({
    id: l.id,
    kind: "lead",
    title: l.clientName || l.title,
    subtitle: `${l.title} · ${getLeadChannel(l)}`,
    value: l.value,
    date: parseLeadCreatedAt(l).toLocaleDateString("pt-BR"),
    owner: l.ownerName || "Não atribuído",
    statusLabel: l.leadStatus || "novo",
  });

  const dealToItem = (d: CrmDeal): DrillDownItem => {
    const owner = leadMap.get(d.leadId)?.ownerName || "Não atribuído";
    return {
      id: d.id,
      kind: "deal",
      title: d.title,
      subtitle: `${leadMap.get(d.leadId)?.clientName || "Contato"} · ${d.funnelName} (${d.stageName})`,
      value: d.amount,
      date: (parseDateSafe(d.updatedAt) || new Date()).toLocaleDateString("pt-BR"),
      owner,
      statusLabel: d.status === "won" ? "Ganho" : d.status === "lost" ? "Perdido" : "Aberto",
    };
  };

  // ── Bloco 1: Financeiro e Receita ──
  const revCurr = wonInPeriod.reduce((s, d) => s + (d.amount || 0), 0);
  const revPrev = wonInPrev.reduce((s, d) => s + (d.amount || 0), 0);
  const ticketCurr = wonInPeriod.length > 0 ? revCurr / wonInPeriod.length : 0;
  const ticketPrev = wonInPrev.length > 0 ? revPrev / wonInPrev.length : 0;
  const openSum = openDeals.reduce((s, d) => s + (d.amount || 0), 0);
  const forecastSum = openDeals.reduce(
    (s, d) => s + (d.amount || 0) * stageProbability(d.stageName),
    0
  );
  const lostRevCurr = lostInPeriod.reduce((s, d) => s + (d.amount || 0), 0);
  const lostRevPrev = lostInPrev.reduce((s, d) => s + (d.amount || 0), 0);

  // ── Bloco 2: Ciclo médio de vendas ──
  const cycleDaysList = wonInPeriod.map((d) => {
    const c = parseDateSafe(d.createdAt)?.getTime() || 0;
    const w = parseDateSafe(d.updatedAt)?.getTime() || c;
    return Math.max(0, (w - c) / (1000 * 60 * 60 * 24));
  });
  const avgCycleCurr =
    cycleDaysList.length > 0
      ? Number((cycleDaysList.reduce((a, b) => a + b, 0) / cycleDaysList.length).toFixed(1))
      : 0;
  const prevCycleDaysList = wonInPrev.map((d) => {
    const c = parseDateSafe(d.createdAt)?.getTime() || 0;
    const w = parseDateSafe(d.updatedAt)?.getTime() || c;
    return Math.max(0, (w - c) / (1000 * 60 * 60 * 24));
  });
  const avgCyclePrev =
    prevCycleDaysList.length > 0
      ? Number((prevCycleDaysList.reduce((a, b) => a + b, 0) / prevCycleDaysList.length).toFixed(1))
      : 0;

  // ── Bloco 3: Leads e Contatos ──
  const sqlLeadsCurr = leadsInPeriod.filter((l) => l.leadStatus === "qualificado");
  const sqlLeadsPrev = leadsInPrev.filter((l) => l.leadStatus === "qualificado");
  const discardedCurr = leadsInPeriod.filter((l) => l.leadStatus === "descartado");
  const discardedPrev = leadsInPrev.filter((l) => l.leadStatus === "descartado");

  // ── Bloco 4: Funil e Taxas de Conversão ──
  const convCurr =
    leadsInPeriod.length > 0
      ? Number(((wonInPeriod.length / leadsInPeriod.length) * 100).toFixed(1))
      : 0;
  const convPrev =
    leadsInPrev.length > 0
      ? Number(((wonInPrev.length / leadsInPrev.length) * 100).toFixed(1))
      : 0;

  const stageLead = scopedLeads;
  const stageContact = scopedLeads.filter(
    (l) => l.leadStatus === "em_contato" || l.leadStatus === "qualificado" || wonInPeriod.some((w) => w.leadId === l.id)
  );
  const stageQualified = scopedLeads.filter(
    (l) => l.leadStatus === "qualificado" || wonInPeriod.some((w) => w.leadId === l.id)
  );
  const stageProposal = allDeals.filter(
    (d) =>
      d.status === "won" ||
      /propost|negoc|fech/i.test(d.stageName)
  );

  const funnelRaw: Array<{ stage: string; items: DrillDownItem[] }> = [
    { stage: "Lead Recebido", items: stageLead.map(leadToItem) },
    { stage: "Em Contato", items: stageContact.map(leadToItem) },
    { stage: "Qualificado (SQL)", items: stageQualified.map(leadToItem) },
    { stage: "Proposta / Negociação", items: stageProposal.map(dealToItem) },
    { stage: "Ganho (Venda)", items: wonInPeriod.map(dealToItem) },
  ];

  const funnelSteps: FunnelStageStep[] = funnelRaw.map((st, idx) => {
    const prevCount = idx === 0 ? st.items.length : funnelRaw[idx - 1].items.length;
    const pct = prevCount > 0 ? Number(((st.items.length / prevCount) * 100).toFixed(1)) : 0;
    return {
      stage: st.stage,
      count: st.items.length,
      conversionFromPrevPct: idx === 0 ? 100 : pct,
      items: st.items,
    };
  });

  // Motivos de perda e descarte
  const reasonMap = new Map<string, LossReasonRow>();
  for (const l of discardedCurr) {
    const r = (l.discardReason || "").trim() || "Não especificado";
    const cur = reasonMap.get(r) || { reason: r, count: 0, lostValue: 0, items: [] };
    cur.count += 1;
    cur.lostValue += l.value || 0;
    cur.items.push(leadToItem(l));
    reasonMap.set(r, cur);
  }
  for (const d of lostInPeriod) {
    const l = leadMap.get(d.leadId);
    if (l && discardedCurr.some((dc) => dc.id === l.id)) continue;
    const r = (l?.discardReason || "").trim() || "Negócio perdido";
    const cur = reasonMap.get(r) || { reason: r, count: 0, lostValue: 0, items: [] };
    cur.count += 1;
    cur.lostValue += d.amount || 0;
    cur.items.push(dealToItem(d));
    reasonMap.set(r, cur);
  }
  const lossReasons = Array.from(reasonMap.values()).sort((a, b) => b.count - a.count);

  // ── Bloco 5: Origem, Equipe, Produtividade e SLA ──
  const channelStats = new Map<string, ChannelPerformanceRow>();
  for (const l of leadsInPeriod) {
    const ch = getLeadChannel(l);
    const cur = channelStats.get(ch) || {
      channel: ch,
      leadsCount: 0,
      wonDealsCount: 0,
      revenue: 0,
      conversionPct: 0,
    };
    cur.leadsCount += 1;
    channelStats.set(ch, cur);
  }
  for (const d of wonInPeriod) {
    const l = leadMap.get(d.leadId);
    const ch = l ? getLeadChannel(l) : "Não informado";
    const cur = channelStats.get(ch) || {
      channel: ch,
      leadsCount: 0,
      wonDealsCount: 0,
      revenue: 0,
      conversionPct: 0,
    };
    cur.wonDealsCount += 1;
    cur.revenue += d.amount || 0;
    channelStats.set(ch, cur);
  }
  const channelPerformance = Array.from(channelStats.values())
    .map((r) => ({
      ...r,
      conversionPct:
        r.leadsCount > 0 ? Number(((r.wonDealsCount / r.leadsCount) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.leadsCount - a.leadsCount);

  // Atividades concluídas no período
  const completedActsCurr = activities.filter(
    (a) =>
      scopedLeadIds.has(a.leadId) &&
      a.status === "completed" &&
      inRange(parseDateSafe(a.completedAt || `${a.dueDate}T${a.dueTime || "12:00"}:00`), bounds.start, bounds.end)
  );
  const completedActsPrev = activities.filter(
    (a) =>
      scopedLeadIds.has(a.leadId) &&
      a.status === "completed" &&
      inRange(parseDateSafe(a.completedAt || `${a.dueDate}T${a.dueTime || "12:00"}:00`), bounds.prevStart, bounds.prevEnd)
  );

  // Ranking por vendedor
  const sellerMap = new Map<string, SellerRankingRow>();
  const ensureSeller = (name: string) => {
    const key = name.trim() || "Não atribuído";
    if (!sellerMap.has(key)) {
      sellerMap.set(key, {
        owner: key,
        leadsCount: 0,
        wonDealsCount: 0,
        revenue: 0,
        conversionPct: 0,
        activitiesCompleted: 0,
      });
    }
    return sellerMap.get(key)!;
  };
  for (const l of leadsInPeriod) ensureSeller(l.ownerName || "Não atribuído").leadsCount += 1;
  for (const d of wonInPeriod) {
    const owner = leadMap.get(d.leadId)?.ownerName || "Não atribuído";
    const s = ensureSeller(owner);
    s.wonDealsCount += 1;
    s.revenue += d.amount || 0;
  }
  for (const a of completedActsCurr) {
    const owner = leadMap.get(a.leadId)?.ownerName || "Não atribuído";
    ensureSeller(owner).activitiesCompleted += 1;
  }
  const sellerRanking = Array.from(sellerMap.values())
    .map((s) => ({
      ...s,
      conversionPct:
        s.leadsCount > 0 ? Number(((s.wonDealsCount / s.leadsCount) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.wonDealsCount - a.wonDealsCount);

  // SLA: tempo médio de primeiro atendimento (em horas)
  const calcAvgSlaHours = (leadSubset: Lead[]): { avg: number; items: DrillDownItem[] } => {
    const diffs: number[] = [];
    const items: DrillDownItem[] = [];
    for (const l of leadSubset) {
      const createdMs = parseLeadCreatedAt(l).getTime();
      const firstContactTimes: number[] = [];
      for (const ev of timeline) {
        if (ev.leadId === l.id && ["call", "email", "message", "note"].includes(ev.type)) {
          const t = new Date(ev.createdAt).getTime();
          if (t >= createdMs) firstContactTimes.push(t);
        }
      }
      for (const act of activities) {
        if (act.leadId === l.id && act.completedAt) {
          const t = new Date(act.completedAt).getTime();
          if (t >= createdMs) firstContactTimes.push(t);
        }
      }
      if (firstContactTimes.length > 0) {
        const minT = Math.min(...firstContactTimes);
        const hrs = (minT - createdMs) / (1000 * 60 * 60);
        diffs.push(hrs);
        items.push({
          ...leadToItem(l),
          subtitle: `1º atendimento em ${hrs.toFixed(1)}h`,
        });
      }
    }
    const avg =
      diffs.length > 0 ? Number((diffs.reduce((a, b) => a + b, 0) / diffs.length).toFixed(1)) : 0;
    return { avg, items };
  };

  const slaCurr = calcAvgSlaHours(leadsInPeriod);
  const slaPrev = calcAvgSlaHours(leadsInPrev);

  const actToItem = (a: CrmActivity): DrillDownItem => ({
    id: a.id,
    kind: "activity",
    title: a.title,
    subtitle: `${leadMap.get(a.leadId)?.clientName || "Lead"} · ${a.type}`,
    date: a.dueDate,
    owner: leadMap.get(a.leadId)?.ownerName || "Não atribuído",
    statusLabel: "Concluída",
  });

  return {
    periodLabel: bounds.label,
    previousPeriodLabel: bounds.prevLabel,
    rangeStart: bounds.start,
    rangeEnd: bounds.end,
    closedRevenue: {
      value: revCurr,
      prevValue: revPrev,
      deltaPct: calcDeltaPct(revCurr, revPrev),
      items: wonInPeriod.map(dealToItem),
    },
    monthlyGoal,
    goalAttainmentPct:
      monthlyGoal > 0 ? Number(((revCurr / monthlyGoal) * 100).toFixed(1)) : 0,
    averageTicket: {
      value: ticketCurr,
      prevValue: ticketPrev,
      deltaPct: calcDeltaPct(ticketCurr, ticketPrev),
      items: wonInPeriod.map(dealToItem),
    },
    openPipeline: {
      value: openSum,
      prevValue: openSum,
      deltaPct: null,
      items: openDeals.map(dealToItem),
    },
    forecastRevenue: {
      value: forecastSum,
      prevValue: forecastSum,
      deltaPct: null,
      items: openDeals.map(dealToItem),
    },
    lostRevenue: {
      value: lostRevCurr,
      prevValue: lostRevPrev,
      deltaPct: calcDeltaPct(lostRevCurr, lostRevPrev),
      items: lostInPeriod.map(dealToItem),
    },
    wonCount: {
      value: wonInPeriod.length,
      prevValue: wonInPrev.length,
      deltaPct: calcDeltaPct(wonInPeriod.length, wonInPrev.length),
      items: wonInPeriod.map(dealToItem),
    },
    lostCount: {
      value: lostInPeriod.length,
      prevValue: lostInPrev.length,
      deltaPct: calcDeltaPct(lostInPeriod.length, lostInPrev.length),
      items: lostInPeriod.map(dealToItem),
    },
    newDealsCount: {
      value: newDealsInPeriod.length,
      prevValue: newDealsInPrev.length,
      deltaPct: calcDeltaPct(newDealsInPeriod.length, newDealsInPrev.length),
      items: newDealsInPeriod.map(dealToItem),
    },
    avgSalesCycleDays: {
      value: avgCycleCurr,
      prevValue: avgCyclePrev,
      deltaPct: calcDeltaPct(avgCycleCurr, avgCyclePrev),
      items: wonInPeriod.map(dealToItem),
    },
    leadsArrived: {
      value: leadsInPeriod.length,
      prevValue: leadsInPrev.length,
      deltaPct: calcDeltaPct(leadsInPeriod.length, leadsInPrev.length),
      items: leadsInPeriod.map(leadToItem),
    },
    newContacts: {
      value: uniqueContactsMap.size,
      prevValue: prevUniqueContactsSet.size,
      deltaPct: calcDeltaPct(uniqueContactsMap.size, prevUniqueContactsSet.size),
      items: Array.from(uniqueContactsMap.values()).map(leadToItem),
    },
    activeContactsTotal: {
      value: activeContactsMap.size,
      prevValue: activeContactsMap.size,
      deltaPct: null,
      items: Array.from(activeContactsMap.values()).map(leadToItem),
    },
    qualifiedLeadsSql: {
      value: sqlLeadsCurr.length,
      prevValue: sqlLeadsPrev.length,
      deltaPct: calcDeltaPct(sqlLeadsCurr.length, sqlLeadsPrev.length),
      items: sqlLeadsCurr.map(leadToItem),
    },
    discardedLeads: {
      value: discardedCurr.length,
      prevValue: discardedPrev.length,
      deltaPct: calcDeltaPct(discardedCurr.length, discardedPrev.length),
      items: discardedCurr.map(leadToItem),
    },
    overallConversionPct: {
      value: convCurr,
      prevValue: convPrev,
      deltaPct: calcDeltaPct(convCurr, convPrev),
      items: wonInPeriod.map(dealToItem),
    },
    funnelSteps,
    lossReasons,
    channelPerformance,
    sellerRanking,
    activitiesCompleted: {
      value: completedActsCurr.length,
      prevValue: completedActsPrev.length,
      deltaPct: calcDeltaPct(completedActsCurr.length, completedActsPrev.length),
      items: completedActsCurr.map(actToItem),
    },
    avgFirstResponseHours: {
      value: slaCurr.avg,
      prevValue: slaPrev.avg,
      deltaPct: calcDeltaPct(slaCurr.avg, slaPrev.avg),
      items: slaCurr.items,
    },
    availableOwners,
    availableFunnels,
    availableChannels,
  };
}
