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
} from "lucide-react";
import type { Column, CrmActivity, CrmDeal, CrmTimelineEvent, Lead } from "./types";
import {
  loadCrmActivities,
  loadCrmDeals,
  loadCrmTimeline,
} from "@/lib/leads/crm-store";
import {
  computeCrmReport,
  type DrillDownItem,
  type KpiMetric,
  type ReportFilters,
} from "@/lib/leads/reports-engine";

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

const DeltaBadge: React.FC<{ deltaPct: number | null; invertGood?: boolean }> = ({
  deltaPct,
  invertGood = false,
}) => {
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
  const now = new Date();
  const [filters, setFilters] = useState<ReportFilters>({
    mode: "month",
    year: now.getFullYear(),
    month: now.getMonth(),
    owner: "all",
    funnel: "all",
    channel: "all",
  });

  const [deals, setDeals] = useState<CrmDeal[]>([]);
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [timeline, setTimeline] = useState<CrmTimelineEvent[]>([]);
  const [goalsByMonth, setGoalsByMonth] = useState<Record<string, number>>({});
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

  const report = useMemo(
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

  const handlePrevMonth = () => {
    const d = new Date(filters.year, filters.month - 1, 1);
    setFilters((f) => ({
      ...f,
      mode: "month",
      year: d.getFullYear(),
      month: d.getMonth(),
    }));
  };

  const handleNextMonth = () => {
    const d = new Date(filters.year, filters.month + 1, 1);
    setFilters((f) => ({
      ...f,
      mode: "month",
      year: d.getFullYear(),
      month: d.getMonth(),
    }));
  };

  const handleSaveGoal = () => {
    const val = parseFloat(goalDraft.replace(/\D/g, "")) || 0;
    const next = { ...goalsByMonth, [monthKey]: val };
    setGoalsByMonth(next);
    try {
      localStorage.setItem(GOALS_KEY, JSON.stringify(next));
    } catch {}
    setEditingGoal(false);
  };

  const handleExportCsv = () => {
    const rows: string[][] = [
      ["Tipo", "Título", "Detalhe", "Valor (R$)", "Data", "Responsável", "Status"],
      ...report.closedRevenue.items.map((i) => [
        "Venda Ganha",
        i.title,
        i.subtitle,
        String(i.value ?? 0),
        i.date || "",
        i.owner || "",
        i.statusLabel || "",
      ]),
      ...report.openPipeline.items.map((i) => [
        "Pipeline Aberto",
        i.title,
        i.subtitle,
        String(i.value ?? 0),
        i.date || "",
        i.owner || "",
        i.statusLabel || "",
      ]),
      ...report.leadsArrived.items.map((i) => [
        "Lead Recebido",
        i.title,
        i.subtitle,
        String(i.value ?? 0),
        i.date || "",
        i.owner || "",
        i.statusLabel || "",
      ]),
    ];

    const csvContent =
      "\uFEFF" +
      rows
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"))
        .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sumios-relatorio-crm-${monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    window.print();
  };

  const renderKpiCard = (
    label: string,
    formattedValue: string,
    metric: KpiMetric,
    subtitle: string,
    invertGood = false
  ) => (
    <button
      type="button"
      onClick={() => setDrillDown({ title: label, items: metric.items })}
      className="text-left bg-white border border-[#eef0f6] hover:border-[#6c63ff]/50 rounded-[22px] p-4 sm:p-5 shadow-sm transition-all cursor-pointer group flex flex-col justify-between"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] group-hover:text-[#6c63ff] transition-colors">
          {label}
        </span>
        <DeltaBadge deltaPct={metric.deltaPct} invertGood={invertGood} />
      </div>
      <div className="font-display text-[26px] sm:text-[30px] font-extrabold text-[#18181b] tracking-[-0.03em] leading-tight my-1.5">
        {formattedValue}
      </div>
      <span className="text-[11.5px] text-[#64748b] font-medium">{subtitle}</span>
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
                title="Próximo mês"
                className="w-8 h-8 rounded-full hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <select
              aria-label="Selecionar mês"
              value={filters.month}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  mode: "month",
                  month: Number(e.target.value),
                }))
              }
              className="bg-[#f8f9fc] border border-[#eef0f6] rounded-full px-3 py-2 text-xs font-bold text-[#18181b] outline-none"
            >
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
                <option key={mName} value={idx}>
                  {mName}
                </option>
              ))}
            </select>

            <input
              type="number"
              aria-label="Selecionar ano"
              value={filters.year}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  mode: "month",
                  year: Number(e.target.value) || now.getFullYear(),
                }))
              }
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
            {report.availableOwners.map((o) => (
              <option key={o} value={o}>
                {o}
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
            {report.availableChannels.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* ── BLOCO 1: FINANCEIRO E RECEITA ── */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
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
            formatBRL(report.closedRevenue.value),
            report.closedRevenue,
            `Anterior: ${formatBRL(report.closedRevenue.prevValue)}`
          )}

          {/* Meta do Mês (Editável) */}
          <div className="bg-[#f1effe] border border-[#6c63ff]/20 rounded-[22px] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4c1d95]">
                Meta do Mês ({report.goalAttainmentPct}%)
              </span>
              {!editingGoal ? (
                <button
                  type="button"
                  onClick={() => {
                    setGoalDraft(String(currentGoal));
                    setEditingGoal(true);
                  }}
                  title="Definir meta do mês"
                  className="p-1 rounded-lg hover:bg-white/60 text-[#6c63ff] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveGoal}
                  className="p-1 rounded-lg bg-[#6c63ff] text-white cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {editingGoal ? (
              <input
                type="number"
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSaveGoal()}
                className="bg-white border border-[#6c63ff] rounded-xl px-3 py-1.5 text-lg font-extrabold text-[#18181b] my-1.5 outline-none"
                autoFocus
              />
            ) : (
              <div className="font-display text-[26px] sm:text-[30px] font-extrabold text-[#18181b] tracking-[-0.03em] leading-tight my-1.5">
                {formatBRL(report.monthlyGoal)}
              </div>
            )}
            <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden">
              <div
                className="h-full bg-[#6c63ff] rounded-full transition-all"
                style={{ width: `${Math.min(100, report.goalAttainmentPct)}%` }}
              />
            </div>
          </div>

          {renderKpiCard(
            "Ticket Médio",
            formatBRL(report.averageTicket.value),
            report.averageTicket,
            `Baseado em ${report.wonCount.value} venda(s)`
          )}

          {renderKpiCard(
            "Pipeline Aberto",
            formatBRL(report.openPipeline.value),
            report.openPipeline,
            `${report.openPipeline.items.length} negócio(s) em andamento`
          )}

          {renderKpiCard(
            "Previsão (Forecast)",
            formatBRL(report.forecastRevenue.value),
            report.forecastRevenue,
            "Ponderado pela etapa do funil"
          )}

          {renderKpiCard(
            "Receita Perdida",
            formatBRL(report.lostRevenue.value),
            report.lostRevenue,
            `Anterior: ${formatBRL(report.lostRevenue.prevValue)}`,
            true
          )}
        </div>
      </section>

      {/* ── BLOCO 2: VENDAS E NEGÓCIOS ── */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 2 · Vendas e Negócios</span>
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {renderKpiCard(
            "Quantidade de Vendas",
            String(report.wonCount.value),
            report.wonCount,
            `Anterior: ${report.wonCount.prevValue}`
          )}
          {renderKpiCard(
            "Negócios Perdidos",
            String(report.lostCount.value),
            report.lostCount,
            `Anterior: ${report.lostCount.prevValue}`,
            true
          )}
          {renderKpiCard(
            "Novas Oportunidades",
            String(report.newDealsCount.value),
            report.newDealsCount,
            "Negócios criados no período"
          )}
          {renderKpiCard(
            "Ciclo Médio de Vendas",
            `${report.avgSalesCycleDays.value}d`,
            report.avgSalesCycleDays,
            "Dias da criação ao ganho"
          )}
        </div>
      </section>

      {/* ── BLOCO 3: LEADS E CONTATOS ── */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <Users className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 3 · Leads e Contatos</span>
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {renderKpiCard(
            "Leads que Chegaram",
            String(report.leadsArrived.value),
            report.leadsArrived,
            "Capturados no período"
          )}
          {renderKpiCard(
            "Novos Contatos Únicos",
            String(report.newContacts.value),
            report.newContacts,
            "Deduplicados por e-mail/tel"
          )}
          {renderKpiCard(
            "Contatos Ativos na Base",
            String(report.activeContactsTotal.value),
            report.activeContactsTotal,
            "Total acumulado ativo"
          )}
          {renderKpiCard(
            "Leads Qualificados (SQL)",
            String(report.qualifiedLeadsSql.value),
            report.qualifiedLeadsSql,
            "Avançaram para qualificação"
          )}
          {renderKpiCard(
            "Leads Descartados",
            String(report.discardedLeads.value),
            report.discardedLeads,
            "Arquivados antes de negócio",
            true
          )}
        </div>
      </section>

      {/* ── BLOCO 4: FUNIL E TAXAS DE CONVERSÃO ── */}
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
                <p className="text-2xl font-extrabold text-[#18181b]">
                  {report.overallConversionPct.value}%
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
                      {formatBRL(lr.lostValue)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── BLOCO 5: ORIGEM, EQUIPE, PRODUTIVIDADE E SLA ── */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#18181b] flex items-center gap-2">
          <Award className="w-4 h-4 text-[#6c63ff]" />
          <span>Bloco 5 · Origem, Equipe e Produtividade (SLA)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {renderKpiCard(
            "Atividades Concluídas",
            String(report.activitiesCompleted.value),
            report.activitiesCompleted,
            "Ligações, reuniões, e-mails e WhatsApp"
          )}
          {renderKpiCard(
            "SLA Médio de 1º Atendimento",
            `${report.avgFirstResponseHours.value}h`,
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
                        {formatBRL(row.revenue)}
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
                        {formatBRL(row.revenue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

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
                        <p className="font-extrabold text-[#18181b]">{formatBRL(item.value)}</p>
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
