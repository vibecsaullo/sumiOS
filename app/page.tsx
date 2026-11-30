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
import { FinanceWhiteChart } from "@/components/dashboard/finance-white-chart";
import {
  FinancePeriodCalendar,
  type DateRange,
} from "@/components/dashboard/finance-period-calendar";

type LeadsPeriod = "all" | "7d" | "15d" | "30d" | "custom";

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
  const [projectSearch, setProjectSearch] = useState("");
  const [leadsPeriod, setLeadsPeriod] = useState<LeadsPeriod>("all");
  const [customStartDate, setCustomStartDate] = useState<string>(() => addDaysYMD(-14));
  const [customEndDate, setCustomEndDate] = useState<string>(() => getLocalTodayStr());
  const [financeCalYear, setFinanceCalYear] = useState<number>(() => new Date().getFullYear());
  const [financeCalMonth, setFinanceCalMonth] = useState<number>(() => new Date().getMonth());
  const [financeRange, setFinanceRange] = useState<DateRange | null>(null);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [animateBars, setAnimateBars] = useState(false);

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

  useEffect(() => {
    refreshDashboardData();
    const raf = requestAnimationFrame(() => setAnimateBars(true));
    const unsubscribe = subscribeDataSync(() => {
      refreshDashboardData();
    });
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
    };
  }, []);

  const handleSaveGoalFromHome = (goal: number | null) => {
    saveMonthlyGoal(goal);
    refreshDashboardData();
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

    if (leadsPeriod === "custom") {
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
    const lastColId = sorted[sorted.length - 1]?.id || "fechou";

    const closedCount = filteredLeads.filter(
      (l) => l.columnId === "fechou" || l.columnId === lastColId
    ).length;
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

        <div className="flex items-center gap-3">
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
                  {activeProjectsCount} ativo(s) · {doneProjectsCount} concluído(s)
                </p>
              </div>
              <Link
                href="/estudio"
                title="Abrir Estúdio completo"
                className="w-9 h-9 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-[#18181b] text-[#475569] hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
              </Link>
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
                      : "Crie seu primeiro projeto no Estúdio para acompanhar prazos aqui."}
                  </p>
                  {!projectSearch && (
                    <Link
                      href="/estudio"
                      className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#18181b] text-white text-xs font-bold hover:bg-[#6c63ff] transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ir para o Estúdio</span>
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

      {/* "Suas ferramentas" Section */}
      <section className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#18181b] tracking-tight">
              Suas ferramentas
            </h2>
          </div>
          <span className="text-xs sm:text-[13px] text-[#64748b] font-semibold">
            Para criar, atender e apresentar
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Quadros */}
          <div className="rounded-[24px] p-5 bg-[#00b8e6] text-white flex flex-col justify-between min-h-[180px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <GitFork className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Link
                href="/quadros"
                className="bg-white text-[#00b8e6] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Criar
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Quadros
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                A tela sem fim pra pensar antes de decidir.
              </p>
            </div>
          </div>

          {/* Formulários */}
          <div className="rounded-[24px] p-5 bg-[#10b981] text-white flex flex-col justify-between min-h-[180px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <FileText className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Link
                href="/formularios"
                className="bg-white text-[#10b981] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Atender
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Formulários
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                Briefing que o cliente responde sem reclamar.
              </p>
            </div>
          </div>

          {/* Contratos */}
          <div className="rounded-[24px] p-5 bg-[#6c63ff] text-white flex flex-col justify-between min-h-[180px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Edit3 className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Link
                href="/contratos"
                className="bg-white text-[#6c63ff] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Atender
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Contratos
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                Contrato assinado sem imprimir nada.
              </p>
            </div>
          </div>

          {/* MotionBox */}
          <div className="rounded-[24px] p-5 bg-[#ff6b3d] text-white flex flex-col justify-between min-h-[180px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Film className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Link
                href="/motionbox"
                className="bg-white text-[#ff6b3d] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Criar
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                MotionBox
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                Animação pronta esperando as suas fotos. Sai em MP4.
              </p>
            </div>
          </div>

          {/* Grid */}
          <div className="rounded-[24px] p-5 bg-[#ffe9a8] text-[#78350f] flex flex-col justify-between min-h-[180px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-[#78350f]/10 flex items-center justify-center">
                <Layers className="w-5 h-5 text-[#78350f]" strokeWidth={2} />
              </div>
              <Link
                href="/estudio"
                className="bg-[#18181b] text-white hover:bg-black text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Criar
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-[#78350f] tracking-tight">
                Grid
              </h3>
              <p className="text-xs text-[#78350f]/80 mt-1 leading-snug">
                Seu logo em SVG vira vídeo animado.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
