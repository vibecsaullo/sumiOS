import type { CrmReportResult, ReportFilters } from "./reports-engine";

function formatBRL(val: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val || 0);
}

function slugifyFilter(val: string): string {
  return val
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildReportFileSlug(filters: ReportFilters): string {
  const ym =
    filters.mode === "last30"
      ? "ultimos-30-dias"
      : `${filters.year}-${String(filters.month + 1).padStart(2, "0")}`;
  const parts = ["relatorio-crm", ym];
  if (filters.owner !== "all") parts.push(slugifyFilter(filters.owner));
  if (filters.funnel !== "all") parts.push(slugifyFilter(filters.funnel));
  if (filters.channel !== "all") parts.push(slugifyFilter(filters.channel));
  return parts.filter(Boolean).join("-");
}

function formatAppliedFilters(report: CrmReportResult, filters: ReportFilters): string {
  const ownerLabel =
    filters.owner === "all"
      ? "Todos"
      : report.availableOwnerOptions?.find((o) => o.id === filters.owner)?.name ||
        filters.owner;
  const channelLabel =
    filters.channel === "all"
      ? "Todos"
      : report.availableChannelOptions?.find((c) => c.key === filters.channel)?.label ||
        filters.channel;
  const funnelLabel = filters.funnel === "all" ? "Todos" : filters.funnel;
  return `Responsável: ${ownerLabel} | Funil: ${funnelLabel} | Canal: ${channelLabel}`;
}

function csvCell(v: unknown): string {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

export function exportCrmReportCsv(
  report: CrmReportResult,
  filters: ReportFilters
): void {
  const statusText =
    report.consolidationStatus === "closed"
      ? report.snapshotMeta?.fromSnapshot
        ? "Consolidado (Snapshot)"
        : "Consolidado"
      : "Parcial - Em andamento";
  const emittedAt = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date());

  const rows: unknown[][] = [
    ["RELATÓRIO EXECUTIVO CRM - SUMIOS"],
    ["Período", report.periodLabel],
    ["Status", statusText],
    ["Filtros Aplicados", formatAppliedFilters(report, filters)],
    ["Emitido em", emittedAt],
    [],
    ["=== RESUMO DOS 5 BLOCOS ==="],
    ["Bloco", "Indicador", "Valor Atual", "Período Anterior", "Variação"],
    ["1. Financeiro", "Receita Fechada", formatBRL(report.closedRevenue.value), formatBRL(report.closedRevenue.prevValue), report.closedRevenue.isNew ? "Novo" : `${report.closedRevenue.deltaPct ?? 0}%`],
    ["1. Financeiro", "Meta do Mês", formatBRL(report.monthlyGoal), "-", `${report.goalAttainmentPct}% atingido`],
    ["1. Financeiro", "Ticket Médio", formatBRL(report.averageTicket.value), formatBRL(report.averageTicket.prevValue), report.averageTicket.isNew ? "Novo" : `${report.averageTicket.deltaPct ?? 0}%`],
    ["1. Financeiro", "Pipeline Aberto", formatBRL(report.openPipeline.value), "-", "-"],
    ["1. Financeiro", "Previsão (Forecast)", formatBRL(report.forecastRevenue.value), "-", "-"],
    ["1. Financeiro", "Receita Perdida", formatBRL(report.lostRevenue.value), formatBRL(report.lostRevenue.prevValue), report.lostRevenue.isNew ? "Novo" : `${report.lostRevenue.deltaPct ?? 0}%`],
    ["2. Vendas", "Vendas Ganhas", report.wonCount.value, report.wonCount.prevValue, report.wonCount.isNew ? "Novo" : `${report.wonCount.deltaPct ?? 0}%`],
    ["2. Vendas", "Negócios Perdidos", report.lostCount.value, report.lostCount.prevValue, report.lostCount.isNew ? "Novo" : `${report.lostCount.deltaPct ?? 0}%`],
    ["2. Vendas", "Novas Oportunidades", report.newDealsCount.value, report.newDealsCount.prevValue, report.newDealsCount.isNew ? "Novo" : `${report.newDealsCount.deltaPct ?? 0}%`],
    ["2. Vendas", "Ciclo Médio (dias)", report.avgSalesCycleDays.value, report.avgSalesCycleDays.prevValue, report.avgSalesCycleDays.isNew ? "Novo" : `${report.avgSalesCycleDays.deltaPct ?? 0}%`],
    ["3. Leads e Contatos", "Leads Recebidos", report.leadsArrived.value, report.leadsArrived.prevValue, report.leadsArrived.isNew ? "Novo" : `${report.leadsArrived.deltaPct ?? 0}%`],
    ["3. Leads e Contatos", "Novos Contatos Únicos", report.newContacts.value, report.newContacts.prevValue, report.newContacts.isNew ? "Novo" : `${report.newContacts.deltaPct ?? 0}%`],
    ["3. Leads e Contatos", "Contatos Ativos na Base", report.activeContactsTotal.value, "-", "-"],
    ["3. Leads e Contatos", "Leads Qualificados (SQL)", report.qualifiedLeadsSql.value, report.qualifiedLeadsSql.prevValue, report.qualifiedLeadsSql.isNew ? "Novo" : `${report.qualifiedLeadsSql.deltaPct ?? 0}%`],
    ["3. Leads e Contatos", "Leads Descartados", report.discardedLeads.value, report.discardedLeads.prevValue, report.discardedLeads.isNew ? "Novo" : `${report.discardedLeads.deltaPct ?? 0}%`],
    ["4. Funil", "Taxa de Conversão Geral", `${report.overallConversionPct.value}%`, `${report.overallConversionPct.prevValue}%`, report.overallConversionPct.isNew ? "Novo" : `${report.overallConversionPct.deltaPct ?? 0}%`],
    ["5. Produtividade", "Atividades Concluídas", report.activitiesCompleted.value, report.activitiesCompleted.prevValue, report.activitiesCompleted.isNew ? "Novo" : `${report.activitiesCompleted.deltaPct ?? 0}%`],
    ["5. Produtividade", "SLA Médio 1º Atendimento (h)", report.avgFirstResponseHours.value, report.avgFirstResponseHours.prevValue, report.avgFirstResponseHours.isNew ? "Novo" : `${report.avgFirstResponseHours.deltaPct ?? 0}%`],
    [],
    ["=== FUNIL DE CONVERSÃO (COORTE DO PERÍODO) ==="],
    ["Etapa", "Quantidade", "Conversão da Etapa Anterior"],
    ...report.funnelSteps.map((s) => [s.stage, s.count, `${s.conversionFromPrevPct}%`]),
    [],
    ["=== DESEMPENHO POR CANAL DE ORIGEM ==="],
    ["Canal", "Leads", "Vendas Ganhas", "Conversão (%)", "Receita"],
    ...report.channelPerformance.map((c) => [
      c.channel,
      c.leadsCount,
      c.wonDealsCount,
      `${c.conversionPct}%`,
      formatBRL(c.revenue),
    ]),
    [],
    ["=== RANKING POR RESPONSÁVEL ==="],
    ["Responsável", "Leads", "Vendas Ganhas", "Conversão (%)", "Atividades", "Receita"],
    ...report.sellerRanking.map((s) => [
      s.owner,
      s.leadsCount,
      s.wonDealsCount,
      `${s.conversionPct}%`,
      s.activitiesCompleted,
      formatBRL(s.revenue),
    ]),
    [],
    ["=== DETALHAMENTO DE REGISTROS DO PERÍODO ==="],
    ["Categoria", "Título", "Detalhe", "Valor", "Data", "Responsável", "Status"],
    ...report.closedRevenue.items.map((i) => [
      "Venda Ganha",
      i.title,
      i.subtitle,
      formatBRL(i.value ?? 0),
      i.date || "",
      i.owner || "",
      i.statusLabel || "",
    ]),
    ...report.openPipeline.items.map((i) => [
      "Pipeline Aberto",
      i.title,
      i.subtitle,
      formatBRL(i.value ?? 0),
      i.date || "",
      i.owner || "",
      i.statusLabel || "",
    ]),
    ...report.leadsArrived.items.map((i) => [
      "Lead Recebido",
      i.title,
      i.subtitle,
      formatBRL(i.value ?? 0),
      i.date || "",
      i.owner || "",
      i.statusLabel || "",
    ]),
  ];

  const csvContent =
    "\uFEFF" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${buildReportFileSlug(filters)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function exportCrmReportPdf(
  report: CrmReportResult,
  filters: ReportFilters
): void {
  if (typeof window === "undefined") return;
  const fileSlug = buildReportFileSlug(filters);
  const statusText =
    report.consolidationStatus === "closed"
      ? "Consolidado"
      : "Parcial - Em andamento";
  const emittedAt = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date());
  const filtersSummary = formatAppliedFilters(report, filters);

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileSlug)}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 14mm 18mm 14mm;
      @bottom-right {
        content: "Página " counter(page) " de " counter(pages);
        font-family: Inter, system-ui, sans-serif;
        font-size: 9px;
        color: #64748b;
      }
      @bottom-left {
        content: "SumiOS CRM · ${escapeHtml(report.periodLabel)}";
        font-family: Inter, system-ui, sans-serif;
        font-size: 9px;
        color: #64748b;
      }
    }
    * { box-sizing: border-box; }
    body {
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .header {
      border-bottom: 2px solid #18181b;
      padding-bottom: 10px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .header h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .header .meta {
      margin-top: 4px;
      font-size: 10px;
      color: #475569;
    }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      background: ${report.consolidationStatus === "closed" ? "#d1fae5" : "#fef3c7"};
      color: ${report.consolidationStatus === "closed" ? "#065f46" : "#92400e"};
    }
    .section {
      margin-bottom: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .section h2 {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #6c63ff;
      margin: 0 0 8px 0;
      border-left: 3px solid #6c63ff;
      padding-left: 8px;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .kpi-card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px;
      background: #f8fafc;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .kpi-card .label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748b;
    }
    .kpi-card .val {
      font-size: 15px;
      font-weight: 800;
      margin: 3px 0;
    }
    .kpi-card .sub {
      font-size: 9px;
      color: #64748b;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
    }
    th, td {
      border-bottom: 1px solid #e2e8f0;
      padding: 6px 8px;
      text-align: left;
      font-size: 10px;
    }
    th {
      background: #f1f5f9;
      font-weight: 700;
      color: #334155;
      text-transform: uppercase;
      font-size: 9px;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Relatório Executivo de CRM — SumiOS</h1>
      <div class="meta">
        <strong>Período:</strong> ${escapeHtml(report.periodLabel)} &nbsp;|&nbsp;
        <strong>Filtros:</strong> ${escapeHtml(filtersSummary)}<br/>
        <strong>Emitido em:</strong> ${escapeHtml(emittedAt)}
      </div>
    </div>
    <span class="badge">${escapeHtml(statusText)}</span>
  </div>

  <div class="section">
    <h2>Bloco 1 — Financeiro e Receita</h2>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="label">Receita Fechada</div><div class="val">${escapeHtml(formatBRL(report.closedRevenue.value))}</div><div class="sub">Meta: ${escapeHtml(formatBRL(report.monthlyGoal))} (${report.goalAttainmentPct}%)</div></div>
      <div class="kpi-card"><div class="label">Ticket Médio</div><div class="val">${escapeHtml(formatBRL(report.averageTicket.value))}</div><div class="sub">${report.wonCount.value} vendas no período</div></div>
      <div class="kpi-card"><div class="label">Pipeline Aberto / Previsão</div><div class="val">${escapeHtml(formatBRL(report.openPipeline.value))}</div><div class="sub">Forecast: ${escapeHtml(formatBRL(report.forecastRevenue.value))}</div></div>
    </div>
  </div>

  <div class="section">
    <h2>Bloco 2 — Vendas e Negócios</h2>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="label">Vendas Ganhas</div><div class="val">${report.wonCount.value}</div><div class="sub">Ciclo médio: ${report.avgSalesCycleDays.value} dias</div></div>
      <div class="kpi-card"><div class="label">Negócios Perdidos</div><div class="val">${report.lostCount.value}</div><div class="sub">Receita perdida: ${escapeHtml(formatBRL(report.lostRevenue.value))}</div></div>
      <div class="kpi-card"><div class="label">Novas Oportunidades</div><div class="val">${report.newDealsCount.value}</div><div class="sub">Criadas no período</div></div>
    </div>
  </div>

  <div class="section">
    <h2>Bloco 3 — Leads e Contatos</h2>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="label">Leads Recebidos</div><div class="val">${report.leadsArrived.value}</div><div class="sub">Contatos únicos: ${report.newContacts.value}</div></div>
      <div class="kpi-card"><div class="label">Qualificados (SQL)</div><div class="val">${report.qualifiedLeadsSql.value}</div><div class="sub">Descartados: ${report.discardedLeads.value}</div></div>
      <div class="kpi-card"><div class="label">Base Ativa</div><div class="val">${report.activeContactsTotal.value}</div><div class="sub">Contatos ativos acumulados</div></div>
    </div>
  </div>

  <div class="section">
    <h2>Bloco 4 — Funil de Conversão (Coorte do Período: ${report.overallConversionPct.value}%)</h2>
    <table>
      <thead><tr><th>Etapa</th><th>Leads</th><th>Conversão da Anterior</th></tr></thead>
      <tbody>
        ${report.funnelSteps.map((s) => `<tr><td>${escapeHtml(s.stage)}</td><td>${s.count}</td><td>${s.conversionFromPrevPct}%</td></tr>`).join("")}
      </tbody>
    </table>
  </div>

  <div class="section">
    <h2>Bloco 5 — Canais, Equipe e Produtividade (SLA: ${report.avgFirstResponseHours.value}h · Atividades: ${report.activitiesCompleted.value})</h2>
    <table>
      <thead><tr><th>Canal</th><th>Leads</th><th>Vendas</th><th>Conversão</th><th>Receita</th></tr></thead>
      <tbody>
        ${report.channelPerformance.map((c) => `<tr><td>${escapeHtml(c.channel)}</td><td>${c.leadsCount}</td><td>${c.wonDealsCount}</td><td>${c.conversionPct}%</td><td>${escapeHtml(formatBRL(c.revenue))}</td></tr>`).join("")}
      </tbody>
    </table>
    <br/>
    <table>
      <thead><tr><th>Responsável</th><th>Leads</th><th>Vendas</th><th>Conversão</th><th>Atividades</th><th>Receita</th></tr></thead>
      <tbody>
        ${report.sellerRanking.map((s) => `<tr><td>${escapeHtml(s.owner)}</td><td>${s.leadsCount}</td><td>${s.wonDealsCount}</td><td>${s.conversionPct}%</td><td>${s.activitiesCompleted}</td><td>${escapeHtml(formatBRL(s.revenue))}</td></tr>`).join("")}
      </tbody>
    </table>
  </div>
</body>
</html>`;

  const printWin = window.open("", "_blank", "width=960,height=720");
  if (!printWin) {
    window.print();
    return;
  }
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  setTimeout(() => {
    printWin.print();
  }, 300);
}
