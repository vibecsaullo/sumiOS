"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  TrendingUp,
  TrendingDown,
  Target,
  Users,
  Briefcase,
  GitBranch,
  Award,
  Clock,
  X,
  Pencil,
  Check,
  Calendar,
  RefreshCw,
} from "lucide-react";
import type { Column, CrmActivity, CrmDeal, CrmTimelineEvent, Lead } from "./types";
import { ScrollReveal } from "@/components/motion";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import {
  loadCrmActivities,
  loadCrmDeals,
  loadCrmTimeline,
} from "@/lib/leads/crm-store";
import {
  computeCrmReport,
  type CrmReportResult,
  type DrillDownItem,
  type KpiMetric,
  type ReportFilters,
} from "@/lib/leads/reports-engine";
import {
  getWorkspaceYearMonth,
  isCurrentYearMonth,
  isFutureYearMonth,
} from "@/lib/leads/report-period";
import {
  exportCrmReportCsv,
  exportCrmReportPdf,
} from "@/lib/leads/reports-export";

interface CrmReportsViewProps {
  leads: Lead[];
  columns: Column[];
}

const GOALS_KEY = "@sumios:crm-goals-v1";

function formatBRL(val: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(val || 0);
}

const DeltaBadge: React.FC<{
  deltaPct: number | null;
  isNew?: boolean;
  invertGood?: boolean;
}> = ({ deltaPct, isNew = false, invertGood = false }) => {
  if (isNew) {
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
          invertGood ? "bg-red-50 text-red-600" : "bg-[#f1effe] text-[#6c63ff]"
        }`}
      >
        Novo
      </span>
    );
  }
  if (deltaPct === null) return null;
  const isZero = deltaPct === 0;
  const isPositive = deltaPct > 0;
  const good = invertGood ? !isPositive : isPositive;

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
        isZero
          ? "bg-slate-100 text-slate-500"
          : good
          ? "bg-emerald-50 text-emerald-700"
          : "bg-red-50 text-red-600"
      }`}
    >
      {!isZero &&
        (isPositive ? (
          <TrendingUp className="w-3 h-3" />
        ) : (
          <TrendingDown className="w-3 h-3" />
        ))}
      <span>
        {isPositive ? "+" : ""}
        {deltaPct}%
      </span>
    </span>
  );
};

export const CrmReportsView: React.FC<CrmReportsViewProps> = ({ leads, columns }) => {
  const { maskCurrency } = usePrivacy();
  const initialYm = getWorkspaceYearMonth();
  const [filters, setFilters] = useState<ReportFilters>({
    mode: "month",
    year: initialYm.year,
    month: initialYm.month,
    owner: "all",
    funnel: "all",
    channel: "all",
  });

  const [deals, setDeals] = useState<CrmDeal[]>([]);
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [timeline, setTimeline] = useState<CrmTimelineEvent[]>([]);
  const [goalsByMonth, setGoalsByMonth] = useState<Record<string, number>>({});
  const [serverReport, setServerReport] = useState<CrmReportResult | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");
  const [drillDown, setDrillDown] = useState<{
    title: string;
    items: DrillDownItem[];
  } | null>(null);

  const monthKey = `${filters.year}-${String(filters.month + 1).padStart(2, "0")}`;

  const reloadOperational = () => {
    setDeals(loadCrmDeals());
    setActivities(loadCrmActivities());
    setTimeline(loadCrmTimeline());
    try {
      const financeGoalRaw = localStorage.getItem("@sumios:finance-goal-v2");
      const parsedFinanceGoal = financeGoalRaw ? parseInt(financeGoalRaw, 10) : NaN;
      if (Number.isFinite(parsedFinanceGoal) && parsedFinanceGoal > 0) {
        setGoalsByMonth((prev) => ({ ...prev, [monthKey]: parsedFinanceGoal }));
        return;
      }
      const rawGoals = localStorage.getItem(GOALS_KEY);
      if (rawGoals) setGoalsByMonth(JSON.parse(rawGoals));
    } catch {}
  };

  useEffect(() => {
    reloadOperational();
    const onSync = () => reloadOperational();
    window.addEventListener("sumios:data-sync", onSync);
    return () => window.removeEventListener("sumios:data-sync", onSync);
  }, []);

  const currentGoal = goalsByMonth[monthKey] ?? 20000;

  const localFallbackReport = useMemo(
    () =>
      computeCrmReport({
        leads,
        columns,
        deals,
        activities,
        timeline,
        filters,
        monthlyGoal: currentGoal,
      }),
    [leads, columns, deals, activities, timeline, filters, currentGoal]
  );

  const fetchServerReport = React.useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        mode: filters.mode,
        year: String(filters.year),
        month: String(filters.month),
        ownerId: filters.owner,
        funnel: filters.funnel,
        channel: filters.channel,
      });
      const res = await fetch(`/api/leads/reports?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data?.report) {
          setServerReport(data.report as CrmReportResult);
        }
      }
    } catch {}
  }, [filters]);

  useEffect(() => {
    void fetchServerReport();
  }, [fetchServerReport, leads.length, columns.length]);

  const report = serverReport || localFallbackReport;

  const handleRecalculateSnapshot = async () => {
    setRecalculating(true);
    try {
      const res = await fetch("/api/leads/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: filters.mode,
          year: filters.year,
          month: filters.month,
          ownerId: filters.owner,
          funnel: filters.funnel,
          channel: filters.channel,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data?.report) {
          setServerReport(data.report as CrmReportResult);
        }
      }
    } finally {
      setRecalculating(false);
    }
  };

  const handlePrevMonth = () => {
    const d = new Date(filters.year, filters.month - 1, 1);
    setFilters((f) => ({
      ...f,
      mode: "month",
      year: d.getFullYear(),
      month: d.getMonth(),
    }));
  };

  const isAtCurrentOrFutureMonth =
    filters.mode === "month" &&
    (isCurrentYearMonth(filters.year, filters.month) ||
      isFutureYearMonth(filters.year, filters.month));

  const handleNextMonth = () => {
    const d = new Date(filters.year, filters.month + 1, 1);
    if (isFutureYearMonth(d.getFullYear(), d.getMonth())) return;
    setFilters((f) => ({
      ...f,
      mode: "month",
      year: d.getFullYear(),
      month: d.getMonth(),
    }));
  };

  const handleSaveGoal = async () => {
    const val = parseFloat(goalDraft.replace(/\D/g, "")) || 0;
    const next = { ...goalsByMonth, [monthKey]: val };
    setGoalsByMonth(next);
    try {
      localStorage.setItem(GOALS_KEY, JSON.stringify(next));
    } catch {}
    setEditingGoal(false);

    try {
      await fetch("/api/leads/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yearMonth: monthKey,
          amountReais: val,
          ownerId: filters.owner,
          funnel: filters.funnel,
        }),
      });
      await fetchServerReport();
    } catch {}
  };

  const handleExportCsv = () => {
    exportCrmReportCsv(report, filters);
  };

  const handleExportPdf = () => {
    exportCrmReportPdf(report, filters);
  };

  const renderKpiCard = (
    label: string,
    formattedValue: React.ReactNode,
    metric: KpiMetric,
    subtitle: string,
    invertGood = false
  ) => (
    <button
      type="button"
      onClick={() => setDrillDown({ title: label, items: metric.items })}
      className="min-w-0 text-left bg-white border border-[#eef0f6] hover:border-[#6c63ff]/50 rounded-[22px] p-3.5 sm:p-5 shadow-sm transition-all cursor-pointer group flex flex-col justify-between"
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] group-hover:text-[#6c63ff] transition-colors truncate">
          {label}
        </span>
        <DeltaBadge
          deltaPct={metric.deltaPct}
          isNew={metric.isNew}
          invertGood={invertGood}
        />
      </div>
      <div className="font-display text-[20px] sm:text-[26px] xl:text-[30px] font-extrabold text-[#18181b] tracking-[-0.03em] leading-tight my-1.5 tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
        {formattedValue}
      </div>
      <span className="text-[11.5px] text-[#64748b] font-medium truncate">{subtitle}</span>
    </button>
  );

  return (
    <div className="space-y-6 pb-12">
      {/* ── CONTROLES E FILTROS GLOBAIS ── */}
      <section className="bg-white border border-[#eef0f6] rounded-[24px] p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Seletor de Período */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-[#f8f9fc] border border-[#eef0f6] rounded-full p-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                title="Mês anterior"
                className="w-8 h-8 rounded-full hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-xs font-extrabold text-[#18181b] capitalize flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#6c63ff]" />
                {report.periodLabel}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                disabled={isAtCurrentOrFutureMonth}
                title={
                  isAtCurrentOrFutureMonth
                    ? "Relatórios futuros não são permitidos"
                    : "Próximo mês"
                }
                className="w-8 h-8 rounded-full hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <span
              className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${
                report.consolidationStatus === "closed"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
              }`}
              title={
                report.snapshotMeta?.fromSnapshot && report.snapshotMeta.generatedAt
                  ? `Snapshot congelado em ${new Date(
                      report.snapshotMeta.generatedAt
                    ).toLocaleString("pt-BR")}`
                  : undefined
              }
            >
              {report.consolidationStatus === "closed"
                ? report.snapshotMeta?.fromSnapshot
                  ? "Consolidado (Snapshot)"
                  : "Consolidado (Fechado)"
                : "Em andamento (Parcial)"}
            </span>

            {report.consolidationStatus === "closed" && (
              <button
                type="button"
                onClick={() => void handleRecalculateSnapshot()}
                disabled={recalculating}
                title="Recalcular snapshot administrativo deste mês fechado"
                className="p-1.5 rounded-full bg-[#f8f9fc] border border-[#eef0f6] hover:border-[#6c63ff] text-[#64748b] hover:text-[#6c63ff] transition-colors cursor-pointer disabled:opacity-50 print:hidden"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${recalculating ? "animate-spin" : ""}`}
                />
              </button>
            )}

            <select
              aria-label="Selecionar mês"
              value={filters.mode === "last30" ? "" : filters.month}
              onChange={(e) => {
                const nextMonth = Number(e.target.value);
                if (Number.isNaN(nextMonth) || isFutureYearMonth(filters.year, nextMonth)) return;
                setFilters((f) => ({
                  ...f,
                  mode: "month",
                  month: nextMonth,
                }));
              }}
              className={`bg-[#f8f9fc] border border-[#eef0f6] rounded-full px-3 py-2 text-xs font-bold outline-none ${
                filters.mode === "last30" ? "text-[#94a3b8]" : "text-[#18181b]"
              }`}
            >
              {filters.mode === "last30" && (
                <option value="" disabled>
                  Mês (30d ativos)
                </option>
              )}
              {[
                "Janeiro",
                "Fevereiro",
                "Março",
                "Abril",
                "Maio",
                "Junho",
                "Julho",
                "Agosto",
                "Setembro",
                "Outubro",
                "Novembro",
                "Dezembro",
              ].map((mName, idx) => (
                <option
                  key={mName}
                  value={idx}
                  disabled={isFutureYearMonth(filters.year, idx)}
                >
                  {mName}
                </option>
              ))}
            </select>

            <input
              type="number"
              aria-label="Selecionar ano"
              max={initialYm.year}
              value={filters.year}
              onChange={(e) => {
                const rawYear = Number(e.target.value) || initialYm.year;
                const clampedYear = Math.min(rawYear, initialYm.year);
                const clampedMonth = isFutureYearMonth(clampedYear, filters.month)
                  ? initialYm.month
                  : filters.month;
                setFilters((f) => ({
                  ...f,
                  mode: "month",
                  year: clampedYear,
                  month: clampedMonth,
                }));
              }}
              className="w-20 bg-[#f8f9fc] border border-[#eef0f6] rounded-full px-3 py-2 text-xs font-bold text-[#18181b] outline-none"
            />

            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({
                  ...f,
                  mode: f.mode === "last30" ? "month" : "last30",
                }))
              }
              className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                filters.mode === "last30"
                  ? "bg-[#6c63ff] text-white border-[#6c63ff]"
                  : "bg-[#f8f9fc] text-[#475569] border-[#eef0f6] hover:border-[#6c63ff]/40"
              }`}
            >
              Últimos 30 dias
            </button>
          </div>

          {/* Exportação */}
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-bold text-[#18181b] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3.5 py-2 rounded-full bg-[#18181b] hover:bg-black text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Exportar PDF</span>
            </button>
          </div>
        </div>

        {/* Filtros de recorte */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#eef0f6]">
          <select
            value={filters.owner}
            onChange={(e) => setFilters((f) => ({ ...f, owner: e.target.value }))}
            className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-2 text-xs font-semibold text-[#18181b] outline-none"
          >
            <option value="all">Responsável: Todos</option>
            {(report.availableOwnerOptions
              ? report.availableOwnerOptions
              : report.availableOwners.map((o) => ({ id: o, name: o }))
            ).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <select
            value={filters.funnel}
            onChange={(e) => setFilters((f) => ({ ...f, funnel: e.target.value }))}
            className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-2 text-xs font-semibold text-[#18181b] outline-none"
          >
            <option value="all">Funil: Todos</option>
            {report.availableFunnels.map((fn) => (
              <option key={fn} value={fn}>
                {fn}
              </option>
            ))}
          </select>

          <select
            value={filters.channel}
            onChange={(e) => setFilters((f) => ({ ...f, channel: e.target.value }))}
            className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-2 text-xs font-semibold text-[#18181b] outline-none"
          >
            <option value="all">Canal de Origem: Todos</option>
            {(report.availableChannelOptions
              ? report.availableChannelOptions
              : report.availableChannels.map((ch) => ({ key: ch, label: ch }))
            ).map((ch) => (
              <option key={ch.key} value={ch.key}>
                {ch.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* ── BLOCO 1: FINANCEIRO E RECEITA ── */}
      <ScrollReveal>
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
            <Target className="w-4 h-4 text-[#6c63ff]" />
            <span>Bloco 1 · Financeiro e Receita</span>
          </h2>
          <span className="text-[11px] text-[#64748b]">
            Comparativo vs {report.previousPeriodLabel} · Clique nos cards para detalhar
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {renderKpiCard(
            "Receita Fechada",
            <AnimatedNumber value={report.closedRevenue.value} format={(v) => formatBRL(Math.round(v))} />,
            report.closedRevenue,
            `Anterior: ${maskCurrency(formatBRL(report.closedRevenue.prevValue))}`
          )}

          {/* Meta do Mês (Sincronizada com Financeiro - Somente Leitura) */}
          <div className="bg-[#f1effe] border border-[#6c63ff]/20 rounded-[22px] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4c1d95]">
                Meta do Mês (
                <AnimatedNumber value={report.goalAttainmentPct} format={(v) => `${Math.round(v)}%`} />
                )
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 text-[#6c63ff]">
                Via Financeiro
              </span>
            </div>
            <div className="font-display text-[26px] sm:text-[30px] font-extrabold text-[#18181b] tracking-[-0.03em] leading-tight my-1.5 tabular-nums">
              <AnimatedNumber value={report.monthlyGoal} format={(v) => formatBRL(Math.round(v))} />
            </div>
            <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden">
              <div
                className="h-full bg-[#6c63ff] rounded-full transition-all"
                style={{ width: `${Math.min(100, report.goalAttainmentPct)}%` }}
              />
            </div>
          </div>

          {renderKpiCard(
            "Ticket Médio",
            <AnimatedNumber value={report.averageTicket.value} format={(v) => formatBRL(Math.round(v))} />,
            report.averageTicket,
            `Baseado em ${report.wonCount.value} venda(s)`
          )}

          {renderKpiCard(
            "Pipeline Aberto",
            <AnimatedNumber value={report.openPipeline.value} format={(v) => formatBRL(Math.round(v))} />,
            report.openPipeline,
            `${report.openPipeline.items.length} negócio(s) em andamento`
          )}

          {renderKpiCard(
            "Previsão (Forecast)",
            <AnimatedNumber value={report.forecastRevenue.value} format={(v) => formatBRL(Math.round(v))} />,
            report.forecastRevenue,
            "Ponderado pela etapa do funil"
          )}

          {renderKpiCard(
            "Receita Perdida",
            <AnimatedNumber value={report.lostRevenue.value} format={(v) => formatBRL(Math.round(v))} />,
            report.lostRevenue,
            `Anterior: ${maskCurrency(formatBRL(report.lostRevenue.prevValue))}`,
            true
          )}
        </div>
      </section>
      </ScrollReveal>

      {/* ── BLOCO 2: VENDAS E NEGÓCIOS ── */}
      <ScrollReveal>
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 2 · Vendas e Negócios</span>
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {renderKpiCard(
            "Quantidade de Vendas",
            <AnimatedNumber value={report.wonCount.value} format={(v) => String(Math.round(v))} />,
            report.wonCount,
            `Anterior: ${report.wonCount.prevValue}`
          )}
          {renderKpiCard(
            "Negócios Perdidos",
            <AnimatedNumber value={report.lostCount.value} format={(v) => String(Math.round(v))} />,
            report.lostCount,
            `Anterior: ${report.lostCount.prevValue}`,
            true
          )}
          {renderKpiCard(
            "Novas Oportunidades",
            <AnimatedNumber value={report.newDealsCount.value} format={(v) => String(Math.round(v))} />,
            report.newDealsCount,
            "Negócios criados no período"
          )}
          {renderKpiCard(
            "Ciclo Médio de Vendas",
            <AnimatedNumber value={report.avgSalesCycleDays.value} format={(v) => `${Math.round(v)}d`} />,
            report.avgSalesCycleDays,
            "Dias da criação ao ganho"
          )}
        </div>
      </section>
      </ScrollReveal>

      {/* ── BLOCO 3: LEADS E CONTATOS ── */}
      <ScrollReveal>
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <Users className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 3 · Leads e Contatos</span>
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {renderKpiCard(
            "Leads que Chegaram",
            <AnimatedNumber value={report.leadsArrived.value} format={(v) => String(Math.round(v))} />,
            report.leadsArrived,
            "Capturados no período"
          )}
          {renderKpiCard(
            "Novos Contatos Únicos",
            <AnimatedNumber value={report.newContacts.value} format={(v) => String(Math.round(v))} />,
            report.newContacts,
            "Deduplicados por e-mail/tel"
          )}
          {renderKpiCard(
            "Contatos Ativos na Base",
            <AnimatedNumber value={report.activeContactsTotal.value} format={(v) => String(Math.round(v))} />,
            report.activeContactsTotal,
            "Total acumulado ativo"
          )}
          {renderKpiCard(
            "Leads Qualificados (SQL)",
            <AnimatedNumber value={report.qualifiedLeadsSql.value} format={(v) => String(Math.round(v))} />,
            report.qualifiedLeadsSql,
            "Avançaram para qualificação"
          )}
          {renderKpiCard(
            "Leads Descartados",
            <AnimatedNumber value={report.discardedLeads.value} format={(v) => String(Math.round(v))} />,
            report.discardedLeads,
            "Arquivados antes de negócio",
            true
          )}
        </div>
      </section>
      </ScrollReveal>

      {/* ── BLOCO 4: FUNIL E TAXAS DE CONVERSÃO ── */}
      <ScrollReveal>
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 4 · Funil, Conversão e Motivos de Perda</span>
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Conversão Geral + Etapas */}
          <div className="lg:col-span-7 bg-white border border-[#eef0f6] rounded-[24px] p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[#eef0f6] pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-[#94a3b8]">
                  Taxa de Conversão Geral
                </p>
                <p className="text-2xl font-extrabold text-[#18181b] tabular-nums">
                  <AnimatedNumber value={report.overallConversionPct.value} format={(v) => `${Math.round(v)}%`} />
                </p>
              </div>
              <DeltaBadge deltaPct={report.overallConversionPct.deltaPct} />
            </div>

            <div className="space-y-2.5">
              {report.funnelSteps.map((st, idx) => {
                const maxCount = Math.max(1, report.funnelSteps[0]?.count || 1);
                const barWidth = Math.max(6, Math.round((st.count / maxCount) * 100));
                return (
                  <button
                    key={st.stage}
                    type="button"
                    onClick={() =>
                      setDrillDown({ title: `Etapa: ${st.stage}`, items: st.items })
                    }
                    className="w-full text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-[#18181b] group-hover:text-[#6c63ff]">
                        {st.stage}
                      </span>
                      <span className="text-[#64748b] font-semibold">
                        {st.count} {idx > 0 ? `(${st.conversionFromPrevPct}% da anterior)` : ""}
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-[#f4f5f9] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#6c63ff] group-hover:bg-[#5a52e0] transition-all"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Motivos de Perda e Descarte */}
          <div className="lg:col-span-5 bg-white border border-[#eef0f6] rounded-[24px] p-5 shadow-sm space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#64748b]">
              Motivos de Perda e Descarte
            </h3>
            {report.lossReasons.length === 0 ? (
              <p className="text-xs text-[#94a3b8] py-8 text-center">
                Nenhuma perda ou descarte registrado no período.
              </p>
            ) : (
              <div className="space-y-2">
                {report.lossReasons.map((lr) => (
                  <button
                    key={lr.reason}
                    type="button"
                    onClick={() =>
                      setDrillDown({ title: `Motivo: ${lr.reason}`, items: lr.items })
                    }
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-[#f8f9fc] hover:bg-[#f1effe] border border-[#eef0f6] text-xs cursor-pointer transition-colors"
                  >
                    <div className="text-left">
                      <p className="font-bold text-[#18181b]">{lr.reason}</p>
                      <p className="text-[11px] text-[#64748b]">{lr.count} ocorrência(s)</p>
                    </div>
                    <span className="font-extrabold text-red-600">
                      {maskCurrency(formatBRL(lr.lostValue))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      </ScrollReveal>

      {/* ── BLOCO 5: ORIGEM, EQUIPE, PRODUTIVIDADE E SLA ── */}
      <ScrollReveal>
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <Award className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 5 · Origem, Equipe e Produtividade (SLA)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {renderKpiCard(
            "Atividades Concluídas",
            <AnimatedNumber value={report.activitiesCompleted.value} format={(v) => String(Math.round(v))} />,
            report.activitiesCompleted,
            "Ligações, reuniões, e-mails e WhatsApp"
          )}
          {renderKpiCard(
            "SLA Médio de 1º Atendimento",
            <AnimatedNumber
              value={report.avgFirstResponseHours.value}
              format={(v) =>
                `${Number.isInteger(report.avgFirstResponseHours.value) ? Math.round(v) : v.toFixed(1)}h`
              }
            />,
            report.avgFirstResponseHours,
            "Tempo da chegada do lead ao 1º contato",
            true
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Desempenho por Canal */}
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-5 shadow-sm overflow-x-auto">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#64748b] mb-3">
              Desempenho por Canal de Origem
            </h3>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#eef0f6] text-[#94a3b8] uppercase text-[10px]">
                  <th className="py-2 pr-2">Canal / UTM</th>
                  <th className="py-2 px-2">Leads</th>
                  <th className="py-2 px-2">Vendas</th>
                  <th className="py-2 px-2">Conv.</th>
                  <th className="py-2 pl-2 text-right">Receita</th>
                </tr>
              </thead>
              <tbody>
                {report.channelPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#94a3b8]">
                      Sem dados no período.
                    </td>
                  </tr>
                ) : (
                  report.channelPerformance.map((row) => (
                    <tr key={row.channel} className="border-b border-[#eef0f6]/60 last:border-0">
                      <td className="py-2.5 pr-2 font-bold text-[#18181b]">{row.channel}</td>
                      <td className="py-2.5 px-2 text-[#475569]">{row.leadsCount}</td>
                      <td className="py-2.5 px-2 text-[#475569]">{row.wonDealsCount}</td>
                      <td className="py-2.5 px-2 font-semibold text-[#6c63ff]">
                        {row.conversionPct}%
                      </td>
                      <td className="py-2.5 pl-2 text-right font-extrabold text-[#18181b]">
                        {maskCurrency(formatBRL(row.revenue))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Ranking por Vendedor */}
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-5 shadow-sm overflow-x-auto">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#64748b] mb-3">
              Ranking por Vendedor / SDR
            </h3>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#eef0f6] text-[#94a3b8] uppercase text-[10px]">
                  <th className="py-2 pr-2">Responsável</th>
                  <th className="py-2 px-2">Leads</th>
                  <th className="py-2 px-2">Vendas</th>
                  <th className="py-2 px-2">Ativ.</th>
                  <th className="py-2 pl-2 text-right">Receita</th>
                </tr>
              </thead>
              <tbody>
                {report.sellerRanking.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#94a3b8]">
                      Sem dados no período.
                    </td>
                  </tr>
                ) : (
                  report.sellerRanking.map((row) => (
                    <tr key={row.owner} className="border-b border-[#eef0f6]/60 last:border-0">
                      <td className="py-2.5 pr-2 font-bold text-[#18181b]">
                        {row.owner}
                        <span className="ml-1.5 text-[10px] font-semibold text-[#6c63ff]">
                          ({row.conversionPct}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-[#475569]">{row.leadsCount}</td>
                      <td className="py-2.5 px-2 text-[#475569]">{row.wonDealsCount}</td>
                      <td className="py-2.5 px-2 text-[#475569]">{row.activitiesCompleted}</td>
                      <td className="py-2.5 pl-2 text-right font-extrabold text-[#18181b]">
                        {maskCurrency(formatBRL(row.revenue))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      </ScrollReveal>

      {/* ── MODAL DRILL-DOWN CLICÁVEL ── */}
      {drillDown && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-sm"
            onClick={() => setDrillDown(null)}
          />
          <div className="relative w-full max-w-2xl bg-white border border-[#eef0f6] rounded-[28px] p-6 shadow-2xl z-10 max-h-[82dvh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b]">{drillDown.title}</h3>
                <p className="text-xs text-[#64748b]">
                  {drillDown.items.length} registro(s) que compõem este indicador
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillDown(null)}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2">
              {drillDown.items.length === 0 ? (
                <p className="text-center text-xs text-[#94a3b8] py-8">
                  Nenhum registro encontrado para este filtro no período.
                </p>
              ) : (
                drillDown.items.map((item) => (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#18181b] truncate">{item.title}</p>
                      <p className="text-[11px] text-[#64748b] truncate">{item.subtitle}</p>
                      <p className="text-[10.5px] text-[#94a3b8] mt-0.5 flex items-center gap-2">
                        {item.owner && <span>Resp: {item.owner}</span>}
                        {item.date && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="w-3 h-3" />
                            {item.date}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {typeof item.value === "number" && (
                        <p className="font-extrabold text-[#18181b]">{maskCurrency(formatBRL(item.value))}</p>
                      )}
                      {item.statusLabel && (
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-white border border-[#eef0f6] text-[10px] font-bold text-[#6c63ff]">
                          {item.statusLabel}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
