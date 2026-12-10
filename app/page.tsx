"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowUpRight,
  Search,
  Calendar as CalendarIcon,
  FolderKanban,
  Target,
  Wallet,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  GitFork,
  FileText,
  Edit3,
  Film,
  Layers,
  Plus,
  Eye,
  EyeOff,
} from "lucide-react";
import { PillDropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { getOrgSwrCache, setOrgSwrCache } from "@/lib/cache/org-swr-cache";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import {
  ROLE_LABELS,
  canAccessFinance,
  canEditCompanyGoals,
  canManageTeam,
  normalizeOrgRole,
} from "@/lib/auth/rbac";

const InviteMemberModal = dynamic(
  () => import("@/components/team/invite-member-modal").then((m) => m.InviteMemberModal),
  { ssr: false }
);
const GoalModal = dynamic(
  () => import("@/components/financeiro/goal-modal").then((m) => m.GoalModal),
  { ssr: false }
);
import type { StudioProject } from "@/components/estudio/types";
import { PAYMENT_STATUS_META } from "@/components/estudio/types";
import type { Lead, Column } from "@/components/leads/types";
import type { Invoice } from "@/components/financeiro/types";
import {
  syncStudioProjectsToInvoices,
  loadMonthlyGoal,
  saveMonthlyGoal,
  computeDashboardFinance,
  formatShortBRL,
  getLocalTodayStr,
  DashboardFinanceMetrics,
} from "@/lib/finance/sync";
import { subscribeDataSync } from "@/lib/sync-events";
import { LeadsPerformanceChart } from "@/components/dashboard/leads-performance-chart";
import { AttentionBox } from "@/components/dashboard/attention-box";
import { FinanceBento } from "@/components/dashboard/finance-bento";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { SlidingSegmentedControl, ScrollReveal } from "@/components/motion";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { FinanceWhiteChart } from "@/components/dashboard/finance-white-chart";
import {
  FinancePeriodCalendar,
  type DateRange,
} from "@/components/dashboard/finance-period-calendar";

type LeadsPeriod = "all" | "month" | "7d" | "15d" | "30d" | "custom";

const DEFAULT_LEAD_COLUMNS: Column[] = [
  { id: "chegou", title: "Chegou", subtitle: "Alguém te procurou", dotColor: "#6c63ff", order: 0 },
  { id: "conversando", title: "Conversando", subtitle: "Você já respondeu", dotColor: "#06b6d4", order: 1 },
  { id: "proposta", title: "Proposta enviada", subtitle: "A bola está com ela", dotColor: "#f59e0b", order: 2 },
  { id: "reuniao", title: "Reunião", subtitle: "Marcada ou acontecida", dotColor: "#ff6b3d", order: 3 },
  { id: "fechou", title: "Fechou", subtitle: "Virou trabalho", dotColor: "#16a34a", order: 4 },
];

const PROJECT_PASTEL_THEMES = [
  {
    bg: "bg-[#ece8fd]",
    border: "border-[#dcd4fc]",
    title: "text-[#2e1065]",
    sub: "text-[#5b21b6]/80",
    barBg: "bg-white/70",
    barFill: "bg-[#6c63ff]",
  },
  {
    bg: "bg-[#e3f1fc]",
    border: "border-[#cde5f9]",
    title: "text-[#0c4a6e]",
    sub: "text-[#0369a1]/80",
    barBg: "bg-white/70",
    barFill: "bg-[#0284c7]",
  },
  {
    bg: "bg-[#e5f9ed]",
    border: "border-[#c7f0d8]",
    title: "text-[#14532d]",
    sub: "text-[#15803d]/80",
    barBg: "bg-white/70",
    barFill: "bg-[#16a34a]",
  },
  {
    bg: "bg-[#fff4d6]",
    border: "border-[#fde6a8]",
    title: "text-[#78350f]",
    sub: "text-[#92400e]/80",
    barBg: "bg-white/70",
    barFill: "bg-[#f59e0b]",
  },
];

const PT_MONTHS: Record<string, number> = {
  jan: 0,
  fev: 1,
  mar: 2,
  abr: 3,
  mai: 4,
  jun: 5,
  jul: 6,
  ago: 7,
  set: 8,
  out: 9,
  nov: 10,
  dez: 11,
};

function parseLeadDate(lead: Lead & { createdAt?: string }): Date {
  const raw = lead.createdAt || lead.updatedAt || "";
  const lower = raw.toLowerCase().trim();
  const now = new Date();

  if (!lower || lower.includes("agora") || lower.includes("hoje")) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (lower.includes("ontem")) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  }

  // ISO or YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const [y, m, d] = raw.slice(0, 10).split("-").map(Number);
    const parsed = new Date(y, m - 1, d);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  // DD/MM/YYYY or DD/MM
  const brSlashMatch = lower.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (brSlashMatch) {
    const day = Number(brSlashMatch[1]);
    const mon = Number(brSlashMatch[2]) - 1;
    const yr = brSlashMatch[3]
      ? brSlashMatch[3].length === 2
        ? 2000 + Number(brSlashMatch[3])
        : Number(brSlashMatch[3])
      : now.getFullYear();
    const parsed = new Date(yr, mon, day);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  // PT-BR short e.g. "29 de nov." or "29 nov"
  const ptMatch = lower.match(/(\d{1,2})\s*(?:de\s+)?([a-zç]{3})/);
  if (ptMatch) {
    const day = Number(ptMatch[1]);
    const mon = PT_MONTHS[ptMatch[2]];
    if (mon !== undefined) {
      return new Date(now.getFullYear(), mon, day);
    }
  }

  const fallback = new Date(raw);
  if (!isNaN(fallback.getTime())) {
    return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
  }

  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addDaysYMD(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatProjectDate(dateStr?: string): string {
  if (!dateStr) return "Sem prazo";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export default function HomePage() {
  const { profile, activeRole, allowedModules, activeOrganizationId } = useAuthProfile();
  const { hideValues, toggleHideValues, maskCurrency } = usePrivacy();
  const firstName = profile?.full_name?.trim().split(" ")[0] || "";
  const canSeeFinance = !activeRole || canAccessFinance(activeRole, allowedModules);
  const canEditGoal = !activeRole || canEditCompanyGoals(activeRole, allowedModules);
  const canInviteMembers = !activeRole || canManageTeam(activeRole, allowedModules);

  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("all");
  const [projectSearch, setProjectSearch] = useState("");
  const [leadsPeriod, setLeadsPeriod] = useState<LeadsPeriod>("all");
  const [customStartDate, setCustomStartDate] = useState<string>(() => addDaysYMD(-14));
  const [customEndDate, setCustomEndDate] = useState<string>(() => getLocalTodayStr());
  const [financeCalYear, setFinanceCalYear] = useState<number>(() =>
    Number(getLocalTodayStr().slice(0, 4))
  );
  const [financeCalMonth, setFinanceCalMonth] = useState<number>(
    () => Number(getLocalTodayStr().slice(5, 7)) - 1
  );
  const [financeMode, setFinanceMode] = useState<"month" | "6m">("month");
  const [financeRange, setFinanceRange] = useState<DateRange | null>(null);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [animateBars, setAnimateBars] = useState(false);
  const [summaryData, setSummaryData] = useState<any>(() =>
    getOrgSwrCache<any>(activeOrganizationId, "dashboard_summary")
  );
  const [loadingSummary, setLoadingSummary] = useState(
    () => !getOrgSwrCache<any>(activeOrganizationId, "dashboard_summary")
  );

  const [projects, setProjects] = useState<StudioProject[]>(
    () => getOrgSwrCache<StudioProject[]>(activeOrganizationId, "dashboard_projects") || []
  );
  const [invoices, setInvoices] = useState<Invoice[]>(
    () => getOrgSwrCache<Invoice[]>(activeOrganizationId, "dashboard_invoices") || []
  );
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadColumns, setLeadColumns] = useState<Column[]>(DEFAULT_LEAD_COLUMNS);
  const [financeMetrics, setFinanceMetrics] = useState<DashboardFinanceMetrics>(() =>
    computeDashboardFinance([], null)
  );

  const refreshDashboardData = () => {
    const { invoices: syncedInvoices, projects: syncedProjects } = syncStudioProjectsToInvoices();
    const goal = loadMonthlyGoal();
    const fin = computeDashboardFinance(syncedInvoices, goal);

    setProjects(syncedProjects);
    setInvoices(syncedInvoices);
    setFinanceMetrics(fin);
    setOrgSwrCache(activeOrganizationId, "dashboard_projects", syncedProjects);
    setOrgSwrCache(activeOrganizationId, "dashboard_invoices", syncedInvoices);

    try {
      const rawCols = localStorage.getItem("@sumios:leads-columns-v2");
      if (rawCols) {
        const parsedCols = JSON.parse(rawCols);
        if (Array.isArray(parsedCols) && parsedCols.length > 0) {
          setLeadColumns(parsedCols);
        }
      }
    } catch {}

    try {
      const rawLeads = localStorage.getItem("@sumios:leads-data-v2");
      if (rawLeads) {
        const parsedLeads = JSON.parse(rawLeads);
        if (Array.isArray(parsedLeads)) {
          setLeads(parsedLeads);
        }
      }
    } catch {}
  };

  const targetYearMonth = `${financeCalYear}-${String(financeCalMonth + 1).padStart(2, "0")}`;

  const swrCacheKey = `__sumios_dashboard_swr_v1:${activeOrganizationId || "default"}:${leadsPeriod}:${targetYearMonth}:${financeMode}:${selectedOwnerId}`;

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(swrCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.ok) {
          setSummaryData(parsed);
          setLoadingSummary(false);
        }
      }
    } catch {}
  }, [swrCacheKey]);

  const fetchServerSummary = async () => {
    try {
      const qs = new URLSearchParams({
        period: leadsPeriod,
        month: targetYearMonth,
        financeMode,
        ownerId: selectedOwnerId,
      });
      if (leadsPeriod === "custom") {
        qs.set("customStart", customStartDate);
        qs.set("customEnd", customEndDate);
      }
      const res = await fetch(`/api/dashboard/summary?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json?.ok) {
          setSummaryData(json);
          setOrgSwrCache(activeOrganizationId, "dashboard_summary", json);
          if (Array.isArray(json.projectsSummary?.items)) {
            try {
              const rawLocal = localStorage.getItem("@sumios:studio-projects-v2");
              const localList: StudioProject[] = rawLocal ? JSON.parse(rawLocal) : [];
              const safeLocalList = Array.isArray(localList) ? localList : [];
              const localById = new Map(safeLocalList.map((lp: any) => [lp.id, lp]));
              const serverIds = new Set<string>();
              const mergedFromServer: StudioProject[] = json.projectsSummary.items.map((p: any) => {
                serverIds.add(p.id);
                const lm = localById.get(p.id);
                const serverAmt = Number(p.amount) > 0 ? Number(p.amount) : Number(lm?.amount || 0);
                const serverPaidAmt = Number(p.paidAmount) > 0 ? Number(p.paidAmount) : Number(lm?.paidAmount || 0);
                const resolvedPaymentStatus =
                  p.paymentStatus === "pago" || lm?.paymentStatus === "pago"
                    ? "pago"
                    : (p.paymentStatus || lm?.paymentStatus || "pendente");
                return {
                  id: p.id,
                  title: p.title,
                  clientName: p.clientName || lm?.clientName || "",
                  columnId: (p.stageId || p.columnId || lm?.columnId || "iniciacao") as any,
                  projectType: p.projectType || lm?.projectType || "other",
                  amount: serverAmt,
                  paidAmount: serverPaidAmt,
                  paymentStatus: resolvedPaymentStatus as any,
                  startDate: p.startDate || lm?.startDate || getLocalTodayStr(),
                  dueDate: p.dueDate || lm?.dueDate || getLocalTodayStr(),
                  priorityTag: lm?.priorityTag || "Em dia",
                  deliverables: Array.isArray(lm?.deliverables) ? lm.deliverables : [],
                  notes: lm?.notes || "",
                  createdAt: p.createdAt || lm?.createdAt || new Date().toISOString(),
                  updatedAt: p.updatedAt || lm?.updatedAt || new Date().toISOString(),
                };
              });
              const remainingLocal = safeLocalList.filter((lp: any) => lp?.id && !serverIds.has(lp.id));
              localStorage.setItem(
                "@sumios:studio-projects-v2",
                JSON.stringify([...mergedFromServer, ...remainingLocal])
              );
              refreshDashboardData();
            } catch {}
          }
          try {
            window.sessionStorage.setItem(swrCacheKey, JSON.stringify(json));
          } catch {}
        }
      }
    } catch {
      // fallback local permanece ativo
    } finally {
      setLoadingSummary(false);
    }
  };

  useEffect(() => {
    refreshDashboardData();
    fetchServerSummary();
    const raf = requestAnimationFrame(() => setAnimateBars(true));
    const unsubscribe = subscribeDataSync(() => {
      refreshDashboardData();
      fetchServerSummary();
    });

    // Realtime com debounce para manter os 5 blocos vivos
    let rtTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (rtTimer) clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        fetchServerSummary();
      }, 600);
    };

    const supabase = createSupabaseBrowserClient();
    const channel =
      supabase && activeOrganizationId
        ? supabase
            .channel(`dashboard-realtime-ssot:${activeOrganizationId}`)
            .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_chats", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "email_threads", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "crm_deals", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "lead_columns", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "projects", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "project_tasks", filter: `organization_id=eq.${activeOrganizationId}` }, scheduleRefresh)
            .subscribe()
        : null;

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      if (rtTimer) clearTimeout(rtTimer);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [activeOrganizationId, leadsPeriod, targetYearMonth, financeMode, selectedOwnerId, customStartDate, customEndDate]);

  const handleSaveGoalFromHome = async (goal: number | null) => {
    saveMonthlyGoal(goal);
    try {
      await fetch("/api/leads/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yearMonth: targetYearMonth,
          amountReais: Math.max(0, Math.round(goal || 0)),
          ownerId: selectedOwnerId !== "all" ? selectedOwnerId : "all",
        }),
      });
    } catch {}
    refreshDashboardData();
    fetchServerSummary();
  };

  // Filtered projects for the left column
  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    const activeFirst = [...projects].sort((a, b) => {
      const aDone = a.columnId === "finalizado" ? 1 : 0;
      const bDone = b.columnId === "finalizado" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
    if (!q) return activeFirst.slice(0, 4);
    return activeFirst
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.clientName || "").toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [projects, projectSearch]);

  const activeProjectsCount = useMemo(
    () => projects.filter((p) => p.columnId !== "finalizado").length,
    [projects]
  );
  const doneProjectsCount = useMemo(
    () => projects.filter((p) => p.columnId === "finalizado").length,
    [projects]
  );

  // Filtered Leads by period (all, 7d, 15d, 30d, custom calendar range) - zero financial data
  const filteredLeads = useMemo(() => {
    if (leadsPeriod === "all") return leads;

    const now = new Date();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    let startDate: Date;
    let endDate: Date = endOfToday;

    if (leadsPeriod === "month") {
      const prefix = targetYearMonth;
      return leads.filter((lead) => {
        const d = parseLeadDate(lead as Lead & { createdAt?: string });
        return d.toISOString().slice(0, 7) === prefix;
      });
    } else if (leadsPeriod === "custom") {
      const [sy, sm, sd] = (customStartDate || addDaysYMD(-14)).split("-").map(Number);
      const [ey, em, ed] = (customEndDate || getLocalTodayStr()).split("-").map(Number);
      startDate = new Date(sy, sm - 1, sd, 0, 0, 0);
      endDate = new Date(ey, em - 1, ed, 23, 59, 59);
    } else {
      const days = leadsPeriod === "7d" ? 7 : leadsPeriod === "15d" ? 15 : 30;
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0);
    }

    return leads.filter((lead) => {
      const d = parseLeadDate(lead as Lead & { createdAt?: string });
      return d >= startDate && d <= endDate;
    });
  }, [leads, leadsPeriod, customStartDate, customEndDate]);

  // Leads health verdict ("bato o olho e sei se foi bom ou ruim") - 100% sincronizado com backend SSOT
  const leadsVerdict = useMemo(() => {
    const serverFunnel = summaryData?.leadsFunnel;
    const total =
      typeof serverFunnel?.totalInPeriod === "number"
        ? serverFunnel.totalInPeriod
        : filteredLeads.length;
    if (total === 0) {
      return {
        tone: "neutral" as const,
        badge: "Sem leads no período",
        cls: "bg-[#f4f5f9] text-[#64748b]",
      };
    }
    const sorted = [...leadColumns].sort((a, b) => a.order - b.order);
    const firstColId = sorted[0]?.id || "chegou";
    const closedCol =
      sorted.find((c) => c.id === "fechou" || /fechad|ganh/i.test(c.title)) ||
      sorted[sorted.length - 1];
    const closedColId = closedCol?.id || "fechou";

    const closedCount =
      typeof serverFunnel?.closedCount === "number"
        ? serverFunnel.closedCount
        : filteredLeads.filter((l) => l.columnId === closedColId).length;
    const stalledCount = serverFunnel?.stages
      ? serverFunnel.stages[0]?.count || 0
      : filteredLeads.filter((l) => l.columnId === firstColId).length;
    const convPct =
      typeof serverFunnel?.conversionPct === "number"
        ? serverFunnel.conversionPct
        : Math.round((closedCount / total) * 100);

    if (convPct >= 20) {
      return {
        tone: "good" as const,
        badge: `Bom ritmo · ${convPct}% converteram`,
        cls: "bg-[#e5f9ed] text-[#15803d]",
      };
    }
    if (closedCount > 0) {
      return {
        tone: "ok" as const,
        badge: `Saudável · ${closedCount} fechado(s) (${convPct}%)`,
        cls: "bg-[#ece8fd] text-[#5b21b6]",
      };
    }
    if (stalledCount / total >= 0.6) {
      return {
        tone: "bad" as const,
        badge: `Atenção · ${stalledCount} parado(s) na entrada`,
        cls: "bg-[#ffdcd5] text-[#991b1b]",
      };
    }
    return {
      tone: "warn" as const,
      badge: `Em negociação · 0 fechados no período`,
      cls: "bg-[#fff4d6] text-[#92400e]",
    };
  }, [filteredLeads, leadColumns, summaryData]);

  // Finance verdict ("bato o olho e sei se foi bom ou ruim")
  const financeVerdict = useMemo(() => {
    if (financeMetrics.netProfitThisMonth < 0) {
      return {
        label: "No vermelho · Despesas acima das entradas",
        cls: "bg-[#ff6b3d] text-white",
      };
    }
    if (financeMetrics.overdueCount > 0) {
      return {
        label: `Atenção · ${financeMetrics.overdueCount} vencido(s)`,
        cls: "bg-[#ffe9a8] text-[#78350f]",
      };
    }
    if (financeMetrics.goalPercent >= 100) {
      return {
        label: "Excelente · Meta batida e caixa positivo",
        cls: "bg-white text-[#6c63ff]",
      };
    }
    if (financeMetrics.receivedThisMonth > 0) {
      return {
        label: `No azul · ${financeMetrics.goalPercent}% da meta`,
        cls: "bg-white/20 text-white border border-white/25",
      };
    }
    return {
      label: "Aguardando recebimentos no mês",
      cls: "bg-white/15 text-white/90 border border-white/20",
    };
  }, [financeMetrics]);

  // Finance white progress rows
  const financeRows = useMemo(() => {
    const goalBase =
      financeMetrics.monthlyGoal && financeMetrics.monthlyGoal > 0
        ? financeMetrics.monthlyGoal
        : Math.max(1, financeMetrics.receivedThisMonth + financeMetrics.toReceiveTotal);

    const receivedPct = Math.min(
      100,
      Math.round((financeMetrics.receivedThisMonth / goalBase) * 100)
    );
    const toReceivePct = Math.min(
      100,
      Math.round((financeMetrics.toReceiveTotal / goalBase) * 100)
    );
    const profitPct =
      financeMetrics.receivedThisMonth > 0
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round((financeMetrics.netProfitThisMonth / financeMetrics.receivedThisMonth) * 100)
            )
          )
        : 0;

    return [
      {
        id: "meta",
        label: "Meta do mês",
        sub:
          financeMetrics.monthlyGoal && financeMetrics.monthlyGoal > 0
            ? `${formatShortBRL(financeMetrics.receivedThisMonth)} de ${formatShortBRL(financeMetrics.monthlyGoal)}`
            : "Clique em Editar meta",
        valueText: `${financeMetrics.goalPercent}%`,
        percent: financeMetrics.goalPercent,
        icon: Target,
      },
      {
        id: "received",
        label: "Entradas recebidas",
        sub: `${financeMetrics.receivedCountThisMonth} lançamento(s) pago(s)`,
        valueText: formatShortBRL(financeMetrics.receivedThisMonth),
        percent: receivedPct,
        icon: TrendingUp,
      },
      {
        id: "toreceive",
        label: "A receber",
        sub: `${financeMetrics.toReceiveCount} em aberto`,
        valueText: formatShortBRL(financeMetrics.toReceiveTotal),
        percent: toReceivePct,
        icon: Clock,
      },
      {
        id: "profit",
        label: "Lucro líquido",
        sub:
          financeMetrics.expensesThisMonth > 0
            ? `Despesas: ${formatShortBRL(financeMetrics.expensesThisMonth)}`
            : "Sem despesas no mês",
        valueText: formatShortBRL(financeMetrics.netProfitThisMonth),
        percent: profitPct,
        icon: Wallet,
      },
    ];
  }, [financeMetrics]);

  const today = new Date();
  const formattedHeaderDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(today)
    .replace("-feira", "")
    .toUpperCase();
  const currentMonthName = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
  }).format(today);

  return (
    <div className="relative space-y-6 animate-fade-in pb-12">
      {/* Top Greeting Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div>
          <span className="type-mono text-[11px] font-medium uppercase tracking-widest text-[#94a3b8]">
            {formattedHeaderDate}
          </span>
          <h1 className="type-display text-3xl sm:text-4xl font-semibold text-[#18181b] mt-0.5">
            {firstName ? (
              <>
                Olá, <span className="text-[#94a3b8] font-medium">{firstName}</span>
              </>
            ) : (
              "Dashboard"
            )}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={toggleHideValues}
            title={hideValues ? "Mostrar valores" : "Ocultar valores"}
            aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              hideValues
                ? "bg-[#18181b] border-[#18181b] text-white"
                : "bg-white border-[#eef0f6] hover:border-[#d8dce8] text-[#475569] hover:text-[#18181b]"
            }`}
          >
            {hideValues ? (
              <EyeOff className="w-4 h-4" strokeWidth={1.9} />
            ) : (
              <Eye className="w-4 h-4" strokeWidth={1.9} />
            )}
          </button>
          <PillDropdown
            label="Todos os usuários"
            align="right"
            value={selectedOwnerId}
            onChange={setSelectedOwnerId}
            options={[
              { label: "Todos os usuários", value: "all" },
              ...(Array.isArray(summaryData?.members)
                ? summaryData.members.map(
                    (m: { id: string; name: string; role?: string; avatarUrl?: string | null }) => ({
                      label: m.name,
                      value: m.id,
                      subtitle: ROLE_LABELS[normalizeOrgRole(m.role)],
                      avatarUrl: m.avatarUrl,
                      initials: m.name
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase())
                        .join("") || "M",
                    })
                  )
                : []),
            ]}
            pendingItems={
              Array.isArray(summaryData?.pendingInvites)
                ? summaryData.pendingInvites.map(
                    (inv: { id: string; email: string; role?: string }) => ({
                      id: inv.id,
                      label: inv.email.endsWith("@whatsapp.local")
                        ? inv.email.replace(/^wpp-/, "").replace("@whatsapp.local", "")
                        : inv.email,
                      subtitle: ROLE_LABELS[normalizeOrgRole(inv.role)],
                    })
                  )
                : []
            }
            footerAction={
              canInviteMembers
                ? {
                    label: "+ Adicionar membro",
                    onClick: () => setIsInviteModalOpen(true),
                  }
                : undefined
            }
          />
        </div>
      </section>

      {/* FAIXA 1: BENTO FINANCEIRO (50% Esquerda / 50% Direita) */}
      {canSeeFinance && (
      <FinanceBento
        data={
          summaryData?.finance
            ? summaryData.finance
            : null
        }
        loading={loadingSummary}
        targetYearMonth={targetYearMonth}
        financeMode={financeMode}
        invoices={invoices}
        viewYear={financeCalYear}
        viewMonth={financeCalMonth}
        selectedRange={financeRange}
        onChangeRange={setFinanceRange}
        onChangeMonth={(ym) => {
          const [y, m] = ym.split("-").map(Number);
          if (y && m) {
            setFinanceCalYear(y);
            setFinanceCalMonth(m - 1);
          }
        }}
        onToggleMode={setFinanceMode}
        onEditGoal={() => {
          if (canEditGoal) setIsGoalModalOpen(true);
        }}
      />
      )}

      {/* FAIXA 2: LEADS E FUNIL (100% de largura, com ScrollReveal sincronizado) */}
      <ScrollReveal>
        <section className="rounded-[28px] bg-white border border-[#eef0f6] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#18181b] tracking-tight">
                Leads e funil
              </h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${leadsVerdict.cls}`}>
                {leadsVerdict.badge}
              </span>
            </div>
            <p className="text-xs text-[#64748b] font-medium mt-0.5">
              <AnimatedNumber
                value={
                  typeof summaryData?.leadsFunnel?.totalInPeriod === "number"
                    ? summaryData.leadsFunnel.totalInPeriod
                    : filteredLeads.length
                }
                format={(v) => String(Math.round(v))}
                duration={0.65}
              />{" "}
              lead(s) no período selecionado
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SlidingSegmentedControl
              layoutId="leads-period-pill"
              value={leadsPeriod}
              onChange={setLeadsPeriod}
              options={[
                { id: "all", label: "Todos" },
                { id: "month", label: "Mês atual" },
                { id: "7d", label: "7 dias" },
                { id: "15d", label: "15 dias" },
                { id: "30d", label: "30 dias" },
                { id: "custom", label: "Personalizado" },
              ]}
            />

            <Link
              href="/leads"
              title="Abrir funil de Leads"
              className="w-9 h-9 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-[#18181b] text-[#475569] hover:text-white flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
            </Link>
          </div>
        </div>

        {leadsPeriod === "custom" && (
          <div className="mb-3 p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">
              Período no calendário:
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-40">
                <DatePicker
                  value={customStartDate}
                  onChange={setCustomStartDate}
                  placeholder="Data inicial"
                />
              </div>
              <span className="text-xs font-bold text-[#94a3b8]">até</span>
              <div className="w-40">
                <DatePicker
                  value={customEndDate}
                  onChange={setCustomEndDate}
                  placeholder="Data final"
                />
              </div>
            </div>
          </div>
        )}

        <LeadsPerformanceChart
          columns={leadColumns}
          leads={filteredLeads}
          serverStages={summaryData?.leadsFunnel?.stages}
          acquisitionSeries={summaryData?.leadsFunnel?.acquisitionSeries}
          newLeadsDelta={summaryData?.leadsFunnel?.newLeadsDelta}
          totalInPeriod={summaryData?.leadsFunnel?.totalInPeriod}
        />

        <div className="mt-3 pt-3 border-t border-[#eef0f6] flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] mr-1">
              CANAIS:
            </span>
            {(summaryData?.leadsFunnel?.topChannels?.length > 0
              ? summaryData.leadsFunnel.topChannels
              : [{ channel: "Orgânico", count: filteredLeads.length }]
            ).map((ch: { channel: string; count: number }) => (
              <span
                key={ch.channel}
                className="px-2.5 py-0.5 rounded-full bg-[#f4f5f9] text-[#475569] text-[11px] font-bold"
              >
                {ch.channel} ·{" "}
                <AnimatedNumber
                  value={ch.count}
                  format={(v) => String(Math.round(v))}
                  duration={0.65}
                />
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/leads?filter=no_contact"
              className="type-mono px-2.5 py-1 rounded-full bg-[#fff4d6] text-[#92400e] hover:bg-[#ffe9a8] text-[11px] font-medium transition-colors whitespace-nowrap"
            >
              Sem 1º contato:{" "}
              <AnimatedNumber
                value={summaryData?.leadsFunnel?.bottlenecks?.noFirstContactCount ?? 0}
                format={(v) => String(Math.round(v))}
                duration={0.65}
              />
            </Link>
            <Link
              href="/leads?filter=stalled"
              className="type-mono px-2.5 py-1 rounded-full bg-[#ffdcd5] text-[#991b1b] hover:bg-[#fecaca] text-[11px] font-medium transition-colors whitespace-nowrap"
            >
              Parados +3d:{" "}
              <AnimatedNumber
                value={summaryData?.leadsFunnel?.bottlenecks?.stalledHotCount ?? 0}
                format={(v) => String(Math.round(v))}
                duration={0.65}
              />
            </Link>
          </div>
        </div>
        </section>
      </ScrollReveal>

      {/* FAIXA 3: PROJETOS (50%) + CAIXA DE ATENÇÃO (50%) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Projetos (50% Esquerda) */}
        <ScrollReveal className="lg:col-span-6 flex">
          <div className="w-full rounded-[28px] bg-white border border-[#eef0f6] p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-[#18181b] tracking-tight">
                  Projetos
                </h2>
                <p className="text-xs text-[#64748b] font-medium mt-0.5">
                  Saúde das entregas em tempo real
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/estudio"
                  className="px-3 py-1.5 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo projeto</span>
                </Link>
                <Link
                  href="/estudio"
                  title="Ver projetos"
                  className="w-9 h-9 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-[#18181b] text-[#475569] hover:text-white flex items-center justify-center transition-colors shrink-0"
                >
                  <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
                </Link>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] px-2 py-2">
                <p className="type-kpi text-sm text-[#18181b]">
                  <AnimatedNumber
                    value={summaryData?.projectsSummary?.activeCount ?? activeProjectsCount}
                    format={(v) => String(Math.round(v))}
                    duration={0.65}
                  />
                </p>
                <p className="text-[10px] font-medium text-[#64748b]">Ativos</p>
              </div>
              <div className="rounded-2xl bg-[#ffdcd5]/50 border border-[#fecaca] px-2 py-2">
                <p className="type-kpi text-sm text-[#991b1b]">
                  <AnimatedNumber
                    value={summaryData?.projectsSummary?.atRiskOrOverdueCount ?? 0}
                    format={(v) => String(Math.round(v))}
                    duration={0.65}
                  />
                </p>
                <p className="text-[10px] font-medium text-[#991b1b]">Atrasados/Risco</p>
              </div>
              <div className="rounded-2xl bg-[#ffe9a8]/60 border border-[#fde68a] px-2 py-2">
                <p className="type-kpi text-sm text-[#78350f]">
                  <AnimatedNumber
                    value={summaryData?.projectsSummary?.waitingClientCount ?? 0}
                    format={(v) => String(Math.round(v))}
                    duration={0.65}
                  />
                </p>
                <p className="text-[10px] font-medium text-[#78350f]">Aguardando</p>
              </div>
              <div className="rounded-2xl bg-[#d8f3e5]/60 border border-[#bbf7d0] px-2 py-2">
                <p className="type-kpi text-sm text-[#14532d]">
                  <AnimatedNumber
                    value={summaryData?.projectsSummary?.completedThisMonthCount ?? doneProjectsCount}
                    format={(v) => String(Math.round(v))}
                    duration={0.65}
                  />
                </p>
                <p className="text-[10px] font-medium text-[#14532d]">Concluídos</p>
              </div>
            </div>

            <div className="mt-3.5 relative flex items-center">
              <input
                type="text"
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder="Buscar projeto ou cliente..."
                className="w-full h-10 pl-4 pr-11 rounded-full bg-[#f4f5f9] border border-transparent focus:border-[#6c63ff]/40 focus:bg-white text-xs font-medium text-[#18181b] placeholder:text-[#94a3b8] outline-none transition-all"
              />
              <span className="absolute right-1.5 w-7 h-7 rounded-full bg-[#18181b] text-white flex items-center justify-center pointer-events-none">
                <Search className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
            </div>

            <div className="mt-3.5 space-y-2.5">
              {filteredProjects.length > 0 ? (
                filteredProjects.map((proj, idx) => {
                  const theme = PROJECT_PASTEL_THEMES[idx % PROJECT_PASTEL_THEMES.length];
                  const delivs = proj.deliverables || [];
                  const doneDelivs = delivs.filter((d) => d.done).length;
                  const pct =
                    delivs.length > 0
                      ? Math.round((doneDelivs / delivs.length) * 100)
                      : proj.columnId === "finalizado"
                        ? 100
                        : 25;

                  return (
                    <Link
                      key={proj.id}
                      href="/estudio"
                      className={`block rounded-[20px] p-3.5 border ${theme.bg} ${theme.border} hover:-translate-y-0.5 transition-all duration-200`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className={`text-sm font-extrabold tracking-tight truncate ${theme.title}`}>
                            {proj.title}
                          </h3>
                          <p className={`text-[11.5px] font-medium truncate mt-0.5 ${theme.sub}`}>
                            {proj.clientName || "Cliente sem nome"}
                          </p>
                        </div>
                        <span className="text-[11px] font-extrabold text-[#18181b] bg-white/80 px-2.5 py-0.5 rounded-full shrink-0 tabular-nums">
                          {maskCurrency(formatShortBRL(proj.amount))}
                        </span>
                      </div>

                      <div className="mt-2.5">
                        <div className={`w-full h-1.5 rounded-full overflow-hidden ${theme.barBg}`}>
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${theme.barFill}`}
                            style={{ width: animateBars ? `${pct}%` : "0%" }}
                          />
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-bold">
                        <span className={theme.title}>{formatProjectDate(proj.dueDate)}</span>
                        <span className="px-2 py-0.5 rounded-full bg-white/80 text-[#475569]">
                          {pct}%
                        </span>
                      </div>
                    </Link>
                  );
                })
              ) : (
                <div className="rounded-[20px] p-6 bg-[#f8f9fc] border border-dashed border-[#d8dce8] text-center">
                  <FolderKanban className="w-6 h-6 text-[#6c63ff] mx-auto mb-2" />
                  <p className="text-sm font-bold text-[#18181b]">
                    {projectSearch ? "Nenhum projeto encontrado" : "Nenhum projeto ativo"}
                  </p>
                  <p className="text-xs text-[#64748b] mt-1">
                    Crie seu primeiro projeto para acompanhar prazos aqui.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
        </ScrollReveal>

        {/* Caixa de Atenção (50% Direita) */}
        <ScrollReveal delay={0.05} className="lg:col-span-6 flex">
          <div className="w-full">
            <AttentionBox
              whatsapp={
                summaryData?.attentionBox?.whatsapp || {
                  unreadChatsCount: 0,
                  oldestChat: null,
                }
              }
              email={
                summaryData?.attentionBox?.email || {
                  unreadInboxCount: 0,
                  followUpDueCount: 0,
                  snoozeWokenCount: 0,
                }
              }
              tasks={summaryData?.attentionBox?.tasks || []}
              loading={loadingSummary}
            />
          </div>
        </ScrollReveal>
      </section>

      <GoalModal
        isOpen={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        currentGoal={
          summaryData?.finance?.monthlyGoalCents
            ? Math.round(summaryData.finance.monthlyGoalCents / 100)
            : financeMetrics.monthlyGoal
        }
        currentMonthName={currentMonthName}
        onSaveGoal={handleSaveGoalFromHome}
      />

      <InviteMemberModal
        isOpen={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        onInvited={() => {
          window.dispatchEvent(new Event("sumios:data-sync"));
        }}
      />
    </div>
  );
}