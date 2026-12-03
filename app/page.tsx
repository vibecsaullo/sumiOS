"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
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
} from "lucide-react";
import { PillDropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { GoalModal } from "@/components/financeiro/goal-modal";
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
  const { profile } = useAuthProfile();
  const firstName = profile?.full_name?.trim().split(" ")[0] || "";
  const studioLabel = profile?.studio_name?.trim() || "Ambiente Principal";

  const [ambient, setAmbient] = useState("principal");
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("all");
  const [projectSearch, setProjectSearch] = useState("");
  const [leadsPeriod, setLeadsPeriod] = useState<LeadsPeriod>("all");
  const [customStartDate, setCustomStartDate] = useState<string>(() => addDaysYMD(-14));
  const [customEndDate, setCustomEndDate] = useState<string>(() => getLocalTodayStr());
  const [financeCalYear, setFinanceCalYear] = useState<number>(() => new Date().getFullYear());
  const [financeCalMonth, setFinanceCalMonth] = useState<number>(() => new Date().getMonth());
  const [financeRange, setFinanceRange] = useState<DateRange | null>(null);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [animateBars, setAnimateBars] = useState(false);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);

  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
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

  const fetchServerSummary = async () => {
    try {
      const qs = new URLSearchParams({
        period: leadsPeriod,
        month: targetYearMonth,
        ownerId: selectedOwnerId,
      });
      if (leadsPeriod === "month") {
      const prefix = targetYearMonth;
      return leads.filter((lead) => {
        const d = parseLeadDate(lead as Lead & { createdAt?: string });
        return d.toISOString().slice(0, 7) === prefix;
      });
    } else if (leadsPeriod === "custom") {
        qs.set("customStart", customStartDate);
        qs.set("customEnd", customEndDate);
      }
      const res = await fetch(`/api/dashboard/summary?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json?.ok) setSummaryData(json);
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
    const channel = supabase
      ? supabase
          .channel("dashboard-realtime-ssot")
          .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_chats" }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "email_threads" }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "crm_deals" }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "project_tasks" }, scheduleRefresh)
          .subscribe()
      : null;

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      if (rtTimer) clearTimeout(rtTimer);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [leadsPeriod, targetYearMonth, selectedOwnerId, customStartDate, customEndDate]);

  const handleSaveGoalFromHome = async (goal: number | null) => {
    saveMonthlyGoal(goal);
    try {
      await fetch("/api/dashboard/goal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yearMonth: targetYearMonth,
          targetCents: Math.max(0, Math.round((goal || 0) * 100)),
          ownerId: selectedOwnerId !== "all" ? selectedOwnerId : null,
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

  // Leads health verdict ("bato o olho e sei se foi bom ou ruim")
  const leadsVerdict = useMemo(() => {
    const total = filteredLeads.length;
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

    const closedCount = filteredLeads.filter((l) => l.columnId === closedColId).length;
    const stalledCount = filteredLeads.filter((l) => l.columnId === firstColId).length;
    const convPct = Math.round((closedCount / total) * 100);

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
  }, [filteredLeads, leadColumns]);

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
      {/* Subtle Atmospheric Pastel Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full bg-[#ece8fd]/70 blur-3xl" />
        <div className="absolute top-12 right-0 w-[460px] h-[460px] rounded-full bg-[#e3f1fc]/70 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-[380px] h-[380px] rounded-full bg-[#ffdcd5]/35 blur-3xl" />
      </div>

      {/* Top Greeting Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#94a3b8]">
            {formattedHeaderDate} · {firstName ? `OLÁ, ${firstName.toUpperCase()}` : "SUMIOS"}
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PillDropdown
            label="Todos os usuários"
            value={selectedOwnerId}
            onChange={setSelectedOwnerId}
            options={[
              { label: "Todos os usuários", value: "all" },
              ...(Array.isArray(summaryData?.members)
                ? summaryData.members.map((m: { id: string; name: string }) => ({
                    label: m.name,
                    value: m.id,
                  }))
                : []),
            ]}
          />
          <PillDropdown
            label="Ambiente"
            value={ambient}
            onChange={setAmbient}
            options={[
              { label: studioLabel, value: "principal" },
              { label: "Estúdio Pessoal", value: "freelance" },
            ]}
          />
        </div>
      </section>

      {/* Main Bento Grid: Left Projetos (col-span-4) + Right Leads & Financeiro (col-span-8) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* ─── LEFT COLUMN: PROJETOS (replaces Frase do Dia) ─── */}
        <div className="lg:col-span-4 rounded-[28px] bg-white/95 backdrop-blur-sm border border-[#eef0f6] p-5 sm:p-6 shadow-[0_8px_30px_rgba(24,24,27,0.04)] flex flex-col justify-between">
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
              <Link
                href="/estudio"
                title="Ver projetos"
                className="w-9 h-9 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-[#18181b] text-[#475569] hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
              </Link>
            </div>

            {/* 4 Contadores Operacionais de Projetos */}
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] px-2 py-2">
                <p className="text-sm font-extrabold text-[#18181b] tabular-nums">
                  {summaryData?.projectsSummary?.activeCount ?? activeProjectsCount}
                </p>
                <p className="text-[10px] font-bold text-[#64748b]">Ativos</p>
              </div>
              <div className="rounded-2xl bg-[#ffdcd5]/50 border border-[#fecaca] px-2 py-2">
                <p className="text-sm font-extrabold text-[#991b1b] tabular-nums">
                  {summaryData?.projectsSummary?.atRiskOrOverdueCount ?? 0}
                </p>
                <p className="text-[10px] font-bold text-[#991b1b]">Risco/Atraso</p>
              </div>
              <div className="rounded-2xl bg-[#ffe9a8]/60 border border-[#fde68a] px-2 py-2">
                <p className="text-sm font-extrabold text-[#78350f] tabular-nums">
                  {summaryData?.projectsSummary?.waitingClientCount ?? 0}
                </p>
                <p className="text-[10px] font-bold text-[#78350f]">Aguardando</p>
              </div>
              <div className="rounded-2xl bg-[#d8f3e5]/60 border border-[#bbf7d0] px-2 py-2">
                <p className="text-sm font-extrabold text-[#14532d] tabular-nums">
                  {summaryData?.projectsSummary?.completedThisMonthCount ?? doneProjectsCount}
                </p>
                <p className="text-[10px] font-bold text-[#14532d]">Concluídos</p>
              </div>
            </div>

            {/* Search Pill */}
            <div className="mt-4 relative flex items-center">
              <input
                type="text"
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder="Buscar projeto ou cliente..."
                className="w-full h-11 pl-4 pr-12 rounded-full bg-[#f4f5f9] border border-transparent focus:border-[#6c63ff]/40 focus:bg-white text-xs sm:text-[13px] font-medium text-[#18181b] placeholder:text-[#94a3b8] outline-none transition-all"
              />
              <span className="absolute right-1.5 w-8 h-8 rounded-full bg-[#18181b] text-white flex items-center justify-center pointer-events-none">
                <Search className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
            </div>

            {/* Stacked Pastel Project Cards */}
            <div className="mt-4 space-y-3">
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
                  const payMeta = PAYMENT_STATUS_META[proj.paymentStatus] || PAYMENT_STATUS_META.pendente;

                  return (
                    <Link
                      key={proj.id}
                      href="/estudio"
                      className={`block rounded-[22px] p-4 border ${theme.bg} ${theme.border} hover:-translate-y-0.5 hover:shadow-md transition-all duration-200`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className={`text-[15px] font-extrabold tracking-tight truncate ${theme.title}`}>
                            {proj.title}
                          </h3>
                          <p className={`text-xs font-medium truncate mt-0.5 ${theme.sub}`}>
                            {proj.clientName || "Cliente sem nome"}
                          </p>
                        </div>
                        <span className="text-[11px] font-extrabold text-[#18181b] bg-white/80 px-2.5 py-0.5 rounded-full shrink-0">
                          {formatShortBRL(proj.amount)}
                        </span>
                      </div>

                      <div className="mt-3">
                        <div className={`w-full h-1.5 rounded-full overflow-hidden ${theme.barBg}`}>
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${theme.barFill}`}
                            style={{ width: animateBars ? `${pct}%` : "0%" }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="w-6 h-6 rounded-full bg-[#18181b] text-white flex items-center justify-center shrink-0">
                            <CalendarIcon className="w-3 h-3" strokeWidth={2} />
                          </span>
                          <span className={`text-[11.5px] font-bold ${theme.title}`}>
                            {formatProjectDate(proj.dueDate)}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white/80 text-[#475569]">
                          {delivs.length > 0 ? `${doneDelivs}/${delivs.length} etapas` : payMeta.label}
                        </span>
                      </div>
                    </Link>
                  );
                })
              ) : (
                <div className="rounded-[22px] p-6 bg-[#f8f9fc] border border-dashed border-[#d8dce8] text-center">
                  <div className="w-10 h-10 rounded-full bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center mx-auto mb-2.5">
                    <FolderKanban className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#18181b]">
                    {projectSearch ? "Nenhum projeto encontrado" : "Nenhum projeto ativo"}
                  </p>
                  <p className="text-xs text-[#64748b] mt-1">
                    {projectSearch
                      ? "Tente buscar por outro nome ou cliente."
                      : "Crie seu primeiro projeto para acompanhar prazos aqui."}
                  </p>
                  {!projectSearch && (
                    <Link
                      href="/estudio"
                      className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#18181b] text-white text-xs font-bold hover:bg-[#6c63ff] transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Novo projeto</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>

          {projects.length > 4 && (
            <Link
              href="/estudio"
              className="mt-4 pt-3 border-t border-[#eef0f6] flex items-center justify-between text-xs font-bold text-[#6c63ff] hover:underline"
            >
              <span>Ver todos os {projects.length} projetos</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {/* ─── RIGHT COLUMN: LEADS (top) + FINANCEIRO ROXO (bottom) ─── */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* TOP RIGHT: LEADS & FUNIL (100% Leads, período 7/15/30/personalizado, veredito bom/ruim) */}
          <div className="rounded-[28px] bg-white/95 backdrop-blur-sm border border-[#eef0f6] p-5 sm:p-6 shadow-[0_8px_30px_rgba(24,24,27,0.04)]">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#18181b] tracking-tight">
                    Leads & Funil
                  </h2>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${leadsVerdict.cls}`}>
                    {leadsVerdict.badge}
                  </span>
                </div>
                <p className="text-xs text-[#64748b] font-medium mt-0.5">
                  {filteredLeads.length} lead(s) no período selecionado
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Period Filter Pills */}
                <div className="inline-flex items-center bg-[#f4f5f9] rounded-full p-1">
                  {(
                    [
                      { id: "all", label: "Todos" },
                      { id: "month", label: "Mês atual" },
                      { id: "7d", label: "7 dias" },
                      { id: "15d", label: "15 dias" },
                      { id: "30d", label: "30 dias" },
                      { id: "custom", label: "Personalizado" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLeadsPeriod(opt.id)}
                      className={`px-3 py-1 rounded-full text-[11.5px] font-bold transition-all cursor-pointer ${
                        leadsPeriod === opt.id
                          ? "bg-[#18181b] text-white shadow-xs"
                          : "text-[#64748b] hover:text-[#18181b]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <Link
                  href="/leads"
                  title="Abrir funil de Leads"
                  className="w-9 h-9 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-[#18181b] text-[#475569] hover:text-white flex items-center justify-center transition-colors shrink-0"
                >
                  <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
                </Link>
              </div>
            </div>

            {/* Custom Calendar Range Picker */}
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

            <LeadsPerformanceChart columns={leadColumns} leads={filteredLeads} />

            {/* Top Canais de Origem + Gargalos Comerciais (SLA) */}
            <div className="mt-3 pt-3 border-t border-[#eef0f6] flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] mr-1">
                  Canais:
                </span>
                {(summaryData?.leadsFunnel?.topChannels?.length > 0
                  ? summaryData.leadsFunnel.topChannels
                  : [{ channel: "Orgânico", count: filteredLeads.length }]
                ).map((ch: { channel: string; count: number }) => (
                  <span
                    key={ch.channel}
                    className="px-2.5 py-0.5 rounded-full bg-[#f4f5f9] text-[#475569] text-[11px] font-bold"
                  >
                    {ch.channel} · {ch.count}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/leads?filter=no_contact"
                  className="px-2.5 py-1 rounded-full bg-[#fff4d6] text-[#92400e] hover:bg-[#ffe9a8] text-[11px] font-bold transition-colors"
                >
                  Sem 1º contato: {summaryData?.leadsFunnel?.bottlenecks?.noFirstContactCount ?? 0}
                </Link>
                <Link
                  href="/leads?filter=stalled"
                  className="px-2.5 py-1 rounded-full bg-[#ffdcd5] text-[#991b1b] hover:bg-[#fecaca] text-[11px] font-bold transition-colors"
                >
                  Parados +3d: {summaryData?.leadsFunnel?.bottlenecks?.stalledHotCount ?? 0}
                </Link>
              </div>
            </div>
          </div>

          {/* BOTTOM RIGHT: FINANCEIRO (Fundo Roxo #6c63ff + Gráficos Brancos) */}
          <div className="rounded-[28px] bg-gradient-to-br from-[#6c63ff] to-[#5a52e0] text-white p-5 sm:p-6 shadow-[0_14px_36px_rgba(108,99,255,0.28)] flex-1 flex flex-col justify-between">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                    Financeiro
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 ${financeVerdict.cls}`}
                  >
                    {financeMetrics.netProfitThisMonth >= 0 && financeMetrics.overdueCount === 0 ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <AlertTriangle className="w-3 h-3" />
                    )}
                    {financeVerdict.label}
                  </span>
                </div>
                <p className="text-xs text-white/75 font-medium mt-0.5 capitalize">
                  Evolução de caixa · {currentMonthName} e últimos 6 meses
                </p>
                {financeMetrics.monthlyGoal && financeMetrics.monthlyGoal > 0 ? (() => {
                  const goalVal = financeMetrics.monthlyGoal;
                  const received = financeMetrics.receivedThisMonth || 0;
                  const pct = Math.min(100, Math.round((received / goalVal) * 100));
                  const missing = Math.max(0, goalVal - received);
                  return (
                    <div className="mt-2.5 bg-white/10 border border-white/15 rounded-2xl px-3 py-2 max-w-md">
                      <div className="flex items-center justify-between gap-3 text-[11px] font-bold text-white">
                        <span>Meta: {formatShortBRL(goalVal)} ({pct}%)</span>
                        <span className="text-white/85">
                          {missing > 0 ? `Falta ${formatShortBRL(missing)}` : "Meta batida!"}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-white transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })() : (
                  <p className="text-[11px] text-white/70 font-medium mt-1">
                    Nenhuma meta definida para {currentMonthName}. Clique em Editar meta.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsGoalModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-full bg-white text-[#6c63ff] hover:bg-white/90 text-[11.5px] font-extrabold transition-colors cursor-pointer shadow-xs"
                >
                  Editar meta
                </button>
                <Link
                  href="/financeiro"
                  title="Abrir Financeiro"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white text-white hover:text-[#6c63ff] flex items-center justify-center transition-colors shrink-0 border border-white/20"
                >
                  <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
                </Link>
              </div>
            </div>

            {/* 4 Métricas Essenciais do Pulso Financeiro */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
              <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/75">
                    Fechado no mês
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold text-white">
                    {summaryData?.finance?.closedDelta?.label || "—"}
                  </span>
                </div>
                <p className="text-sm sm:text-base font-extrabold text-white mt-1 tabular-nums">
                  {formatShortBRL(
                    summaryData?.finance
                      ? summaryData.finance.closedRevenueCents / 100
                      : financeMetrics.receivedThisMonth
                  )}
                </p>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/75 block">
                  Pipeline Aberto
                </span>
                <p className="text-sm sm:text-base font-extrabold text-white mt-1 tabular-nums">
                  {formatShortBRL((summaryData?.finance?.openPipelineCents || 0) / 100)}
                </p>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/75 block">
                  Previsão (Forecast)
                </span>
                <p className="text-sm sm:text-base font-extrabold text-white mt-1 tabular-nums">
                  {formatShortBRL((summaryData?.finance?.weightedForecastCents || 0) / 100)}
                </p>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/75 block">
                  A Receber (Projetos)
                </span>
                <p className="text-sm sm:text-base font-extrabold text-white mt-1 tabular-nums">
                  {formatShortBRL((summaryData?.finance?.receivablesThisMonthCents || 0) / 100)}
                </p>
              </div>
            </div>

            {/* Content: White Chart Card (Left) + Heatmap Period Calendar (Right) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              <div className="md:col-span-7">
                <FinanceWhiteChart
                  invoices={invoices}
                  monthlyGoal={financeMetrics.monthlyGoal}
                  selectedRange={financeRange}
                />
              </div>

              <div className="md:col-span-5">
                <FinancePeriodCalendar
                  invoices={invoices}
                  viewYear={financeCalYear}
                  viewMonth={financeCalMonth}
                  onChangeMonth={(y, m) => {
                    setFinanceCalYear(y);
                    setFinanceCalMonth(m);
                  }}
                  selectedRange={financeRange}
                  onChangeRange={setFinanceRange}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <GoalModal
        isOpen={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        currentGoal={financeMetrics.monthlyGoal}
        currentMonthName={currentMonthName}
        onSaveGoal={handleSaveGoalFromHome}
      />

      {/* BLOCO 4: CAIXA DE ATENÇÃO (ocupa a área reorganizada) */}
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
  );
}
