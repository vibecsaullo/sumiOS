"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Target,
  CheckCircle2,
  Calendar,
  Check,
  Edit2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PastelCard } from "@/components/ui/pastel-card";
import { Invoice, MonthlyRevenue } from "@/components/financeiro/types";
import { GoalModal } from "@/components/financeiro/goal-modal";
import { InvoiceModal } from "@/components/financeiro/invoice-modal";

const DEFAULT_INVOICES: Invoice[] = [
  {
    id: "inv-1",
    clientName: "Studio Lumina",
    description: "Sinal 50% - Design de App Mobile",
    amount: 3000,
    dueDate: "2026-10-18",
    status: "received",
    receivedAt: "2026-10-17T14:30:00Z",
  },
  {
    id: "inv-2",
    clientName: "Studio Lumina",
    description: "Parcela Final - Entrega e Design System",
    amount: 3000,
    dueDate: "2026-10-30",
    status: "pending",
  },
  {
    id: "inv-3",
    clientName: "Juliana Rocha",
    description: "Fase 1 - Redesign E-commerce B2B",
    amount: 6000,
    dueDate: "2026-11-05",
    status: "pending",
  },
  {
    id: "inv-4",
    clientName: "Nexura Tech",
    description: "Landing Page - Manutenção & Otimização",
    amount: 1500,
    dueDate: "2026-10-12",
    status: "overdue",
  },
];

function buildHistoricMonths(): MonthlyRevenue[] {
  const now = new Date();
  const sampleAmounts = [4800, 7200, 5500, 8900, 6400, 0];
  return Array.from({ length: 6 }, (_, i) => {
    const offset = i - 5;
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const rawShort = new Intl.DateTimeFormat("pt-BR", { month: "short" })
      .format(d)
      .replace(".", "");
    const label = rawShort.charAt(0).toUpperCase() + rawShort.slice(1);
    return {
      month: `${y}-${m}`,
      year: y,
      label,
      amount: sampleAmounts[i] ?? 0,
      ...(offset === 0 ? { isCurrent: true } : {}),
    };
  });
}

const HISTORIC_MONTHS: MonthlyRevenue[] = buildHistoricMonths();

export default function FinanceiroPage() {
  const now = new Date();
  const currentMonthName = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(now);
  const currentYear = now.getFullYear();

  // State
  const [invoices, setInvoices] = useState<Invoice[]>(DEFAULT_INVOICES);
  const [monthlyGoal, setMonthlyGoal] = useState<number | null>(10000);
  const [hoveredMonth, setHoveredMonth] = useState<MonthlyRevenue | null>(null);

  // Modals state
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  // Load from localStorage
  useEffect(() => {
    try {
      const savedGoal = localStorage.getItem("@sumios:finance-goal-v2");
      const savedInvoices = localStorage.getItem("@sumios:finance-invoices-v2");

      if (savedGoal !== null) {
        setMonthlyGoal(savedGoal ? parseInt(savedGoal, 10) : null);
      }
      if (savedInvoices) {
        setInvoices(JSON.parse(savedInvoices));
      }
    } catch (e) {
      console.error("Erro ao carregar dados financeiros locais:", e);
    }
  }, []);

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        "@sumios:finance-goal-v2",
        monthlyGoal !== null ? monthlyGoal.toString() : ""
      );
    } catch (e) {
      console.error(e);
    }
  }, [monthlyGoal]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "@sumios:finance-invoices-v2",
        JSON.stringify(invoices)
      );
    } catch (e) {
      console.error(e);
    }
  }, [invoices]);

  // Currency Formatter
  const formatBRL = (val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(val);
  };

  // Calculations
  const metrics = useMemo(() => {
    const receivedThisMonthInvoices = invoices.filter(
      (inv) => inv.status === "received"
    );
    const receivedThisMonth = receivedThisMonthInvoices.reduce(
      (acc, inv) => acc + inv.amount,
      0
    );

    const priorMonthsTotal = HISTORIC_MONTHS.slice(0, 5).reduce(
      (acc, m) => acc + m.amount,
      0
    );
    const receivedInYear = priorMonthsTotal + receivedThisMonth;

    const pendingInvoices = invoices.filter((inv) => inv.status === "pending");
    const aReceber = pendingInvoices.reduce((acc, inv) => acc + inv.amount, 0);

    const overdueInvoices = invoices.filter((inv) => inv.status === "overdue");
    const atrasado = overdueInvoices.reduce((acc, inv) => acc + inv.amount, 0);

    let goalPercent = 0;
    let goalDifference = 0;
    if (monthlyGoal && monthlyGoal > 0) {
      goalPercent = Math.min(
        100,
        Math.round((receivedThisMonth / monthlyGoal) * 100)
      );
      goalDifference = monthlyGoal - receivedThisMonth;
    }

    return {
      receivedThisMonth,
      receivedCount: receivedThisMonthInvoices.length,
      receivedInYear,
      aReceber,
      pendingCount: pendingInvoices.length,
      atrasado,
      overdueCount: overdueInvoices.length,
      goalPercent,
      goalDifference,
    };
  }, [invoices, monthlyGoal]);

  // Update current month in historic array for chart
  const updatedHistoricMonths = useMemo(() => {
    return HISTORIC_MONTHS.map((m) => {
      if (m.isCurrent) {
        return { ...m, amount: metrics.receivedThisMonth };
      }
      return m;
    });
  }, [metrics.receivedThisMonth]);

  const maxMonthAmount = useMemo(() => {
    return Math.max(...updatedHistoricMonths.map((m) => m.amount), 10000);
  }, [updatedHistoricMonths]);

  // Handlers
  const handleToggleStatus = (invoiceId: string) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id === invoiceId) {
          const nextStatus =
            inv.status === "received" ? "pending" : "received";
          return {
            ...inv,
            status: nextStatus,
            receivedAt:
              nextStatus === "received" ? new Date().toISOString() : undefined,
          };
        }
        return inv;
      })
    );
  };

  const handleSaveInvoice = (
    data: Omit<Invoice, "id"> & { id?: string }
  ) => {
    if (data.id) {
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === data.id
            ? {
                ...inv,
                clientName: data.clientName,
                description: data.description,
                amount: data.amount,
                dueDate: data.dueDate,
                status: data.status,
                receivedAt: data.receivedAt,
              }
            : inv
        )
      );
    } else {
      const newInv: Invoice = {
        id: `inv-${Date.now()}`,
        clientName: data.clientName,
        description: data.description,
        amount: data.amount,
        dueDate: data.dueDate,
        status: data.status,
        receivedAt: data.receivedAt,
      };
      setInvoices((prev) => [newInv, ...prev]);
    }
  };

  const handleDeleteInvoice = (id: string) => {
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12 select-none">
      {/* 1. Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            FLUXO DE CAIXA
          </span>
          <h1 className="text-[34px] font-extrabold tracking-tight text-[#18181b] leading-tight font-display mt-0.5">
            Financeiro
          </h1>
          <p className="text-[#64748b] text-[15px] font-medium mt-1">
            Quanto entrou, quanto falta e o que vence.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
            onClick={() => {
              setEditingInvoice(null);
              setIsInvoiceModalOpen(true);
            }}
          >
            Novo recebimento
          </Button>
        </div>
      </div>

      {/* 2. Bloco de Destaque Superior & Widget de Meta */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 py-2">
        {/* Métrica Gigante */}
        <div>
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#94a3b8] block">
            RECEBIDO EM {currentMonthName.toUpperCase()}
          </span>
          <div className="font-display text-4xl sm:text-[52px] font-extrabold text-[#18181b] leading-tight my-1">
            {formatBRL(metrics.receivedThisMonth)}
          </div>
          <p className="text-xs text-[#64748b] font-semibold">
            {metrics.receivedCount === 0
              ? "Nenhuma parcela recebida neste mês ainda"
              : `${metrics.receivedCount} ${
                  metrics.receivedCount === 1
                    ? "parcela recebida"
                    : "parcelas recebidas"
                }`}
          </p>
        </div>

        {/* Widget de Meta Mensal Interativa (Card Branco com Barra #6c63ff) */}
        <div className="w-full lg:max-w-xl">
          {monthlyGoal === null || monthlyGoal === 0 ? (
            /* Estado Sem Meta Definida */
            <div className="bg-white border border-[#eef0f6] rounded-full px-5 py-3.5 flex items-center justify-between gap-4 shadow-sm hover:border-[#d8dce8] transition-all">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#f1effe] flex items-center justify-center text-[#6c63ff] shrink-0">
                  <Target className="w-4 h-4" strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-[13px] font-bold text-[#18181b] truncate">
                    Quer uma meta para {currentMonthName}?
                  </h4>
                  <p className="text-[11.5px] text-[#64748b] truncate mt-0.5">
                    Opcional. Só um número para acompanhar o que entra.
                  </p>
                </div>
              </div>

              <Button
                variant="primary"
                size="sm"
                className="shrink-0 text-xs px-4"
                onClick={() => setIsGoalModalOpen(true)}
              >
                Definir
              </Button>
            </div>
          ) : (
            /* Estado Com Meta Definida */
            <div className="bg-white border border-[#eef0f6] rounded-[28px] sm:rounded-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm group hover:border-[#6c63ff]/30 transition-all">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center shadow-2xs shrink-0">
                  <Target className="w-5 h-5" strokeWidth={2} />
                </div>

                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="font-extrabold text-[#18181b]">
                      Meta: {formatBRL(monthlyGoal)}
                    </span>
                    <span className="font-bold text-[#6c63ff]">
                      {metrics.goalPercent}% atingido
                    </span>
                  </div>

                  {/* Barra de progresso #6c63ff */}
                  <div className="w-full h-2 bg-[#f1effe] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#6c63ff] rounded-full transition-all duration-500"
                      style={{ width: `${metrics.goalPercent}%` }}
                    />
                  </div>

                  <p className="text-[11px] text-[#64748b] font-semibold mt-1.5 truncate">
                    {metrics.goalDifference > 0
                      ? `Faltam ${formatBRL(metrics.goalDifference)} de ${formatBRL(monthlyGoal)}`
                      : `Meta batida com ${formatBRL(Math.abs(metrics.goalDifference))} além! 🎉`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsGoalModalOpen(true)}
                className="self-end sm:self-center text-xs font-bold px-3.5 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] transition-colors cursor-pointer shrink-0"
              >
                Editar meta
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Os Três Signature Pastel Metric Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <PastelCard
          variant="mint"
          label={`RECEBIDO EM ${currentYear}`}
          value={formatBRL(metrics.receivedInYear)}
          footerText="Total acumulado no ano"
        />

        <PastelCard
          variant="ice"
          label="A RECEBER"
          value={formatBRL(metrics.aReceber)}
          footerText={
            metrics.aReceber === 0
              ? "Nada em aberto no momento"
              : `Previsão de ${metrics.pendingCount} ${
                  metrics.pendingCount === 1 ? "parcela futura" : "parcelas futuras"
                }`
          }
        />

        <PastelCard
          variant="coral"
          label="ATRASADO"
          value={formatBRL(metrics.atrasado)}
          footerText={
            metrics.atrasado === 0
              ? "Nenhuma parcela vencida"
              : `${metrics.overdueCount} ${
                  metrics.overdueCount === 1 ? "cobrança pendente" : "cobranças pendentes"
                }`
          }
        />
      </section>

      {/* 4. Painéis de Histórico & Recebimentos */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Painel 1: Faturamento Últimos 6 Meses */}
        <div className="lg:col-span-5 rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 bg-white border border-[#eef0f6] flex flex-col justify-between min-h-[340px] sm:min-h-[360px] shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b] tracking-tight">
                  Faturamento
                </h3>
                <p className="text-xs text-[#64748b] mt-0.5">Últimos 6 meses</p>
              </div>

              <div className="text-right">
                <span className="font-display text-2xl font-extrabold text-[#18181b]">
                  {formatBRL(
                    updatedHistoricMonths.reduce((acc, m) => acc + m.amount, 0)
                  )}
                </span>
                <span className="block text-[11px] text-[#64748b] font-semibold">
                  Total faturado
                </span>
              </div>
            </div>

            {/* Hover details pill */}
            <div className="h-6 mt-3">
              {hoveredMonth ? (
                <div className="text-xs font-bold text-[#6c63ff] inline-flex items-center gap-1.5 animate-fade-in bg-[#f1effe] px-2.5 py-0.5 rounded-full">
                  <span>{hoveredMonth.label}/2026:</span>
                  <span>{formatBRL(hoveredMonth.amount)}</span>
                </div>
              ) : (
                <span className="text-[11px] text-[#94a3b8]">
                  Passe o cursor sobre os meses para detalhes
                </span>
              )}
            </div>
          </div>

          {/* Gráfico de Colunas Minimalista Claro */}
          <div className="pt-6">
            <div className="flex items-end justify-between gap-3 h-36 border-b border-[#eef0f6] pb-2">
              {updatedHistoricMonths.map((m) => {
                const heightPercent = Math.max(
                  8,
                  Math.round((m.amount / maxMonthAmount) * 100)
                );
                const isHovered = hoveredMonth?.label === m.label;

                return (
                  <div
                    key={m.label}
                    onMouseEnter={() => setHoveredMonth(m)}
                    onMouseLeave={() => setHoveredMonth(null)}
                    className="flex-1 flex flex-col items-center gap-2 group cursor-pointer"
                  >
                    <div
                      className={`w-full max-w-[38px] rounded-t-full transition-all duration-300 ${
                        m.isCurrent
                          ? "bg-[#6c63ff] shadow-md shadow-[#6c63ff]/25"
                          : isHovered
                          ? "bg-[#6c63ff]/70"
                          : "bg-[#ece8fd] group-hover:bg-[#6c63ff]/40"
                      }`}
                      style={{ height: `${heightPercent}%` }}
                    />
                    <span
                      className={`text-xs font-bold transition-colors ${
                        m.isCurrent
                          ? "text-[#6c63ff]"
                          : isHovered
                          ? "text-[#18181b]"
                          : "text-[#64748b]"
                      }`}
                    >
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#64748b] font-medium pt-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#6c63ff]" />
                Mês atual ({currentMonthName})
              </span>
              <span>
                Média:{" "}
                <strong className="text-[#18181b]">
                  {formatBRL(
                    Math.round(
                      updatedHistoricMonths.reduce((acc, m) => acc + m.amount, 0) / 6
                    )
                  )}
                </strong>
                /mês
              </span>
            </div>
          </div>
        </div>

        {/* Painel 2: Próximos Recebimentos */}
        <div className="lg:col-span-7 rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 bg-white border border-[#eef0f6] flex flex-col justify-between min-h-[340px] sm:min-h-[360px] shadow-sm">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b] tracking-tight">
                  Próximos recebimentos
                </h3>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Faturas agendadas e histórico de parcelas dos clientes
                </p>
              </div>

              <Button
                variant="secondary"
                size="sm"
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => {
                  setEditingInvoice(null);
                  setIsInvoiceModalOpen(true);
                }}
              >
                Nova fatura
              </Button>
            </div>

            {/* Invoices List */}
            <div className="divide-y divide-[#eef0f6] max-h-[320px] overflow-y-auto no-scrollbar">
              {invoices.length === 0 ? (
                <div className="py-12 text-center">
                  <div className="inline-flex p-3 rounded-full bg-[#d8f3e5] text-[#14532d] mb-2">
                    <CheckCircle2 className="w-5 h-5 text-[#16a34a]" />
                  </div>
                  <p className="text-sm font-bold text-[#18181b]">
                    Tudo recebido por aqui.
                  </p>
                  <p className="text-xs text-[#64748b] mt-0.5">
                    Nenhuma parcela pendente ou atrasada no momento.
                  </p>
                </div>
              ) : (
                invoices.map((inv) => {
                  const isReceived = inv.status === "received";
                  const isOverdue = inv.status === "overdue";

                  return (
                    <div
                      key={inv.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group hover:bg-[#f8f9fc] px-2 rounded-[16px] transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {/* Status Icon */}
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(inv.id)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-transform active:scale-90 cursor-pointer ${
                            isReceived
                              ? "bg-[#d8f3e5] text-[#14532d]"
                              : isOverdue
                              ? "bg-[#ffdcd5] text-[#7f1d1d]"
                              : "bg-[#f4f5f9] border border-[#e2e8f0] text-[#64748b] hover:text-[#18181b]"
                          }`}
                          title={
                            isReceived
                              ? "Clique para desfazer recebimento"
                              : "Marcar como recebido"
                          }
                        >
                          <Check
                            className="w-3.5 h-3.5"
                            strokeWidth={isReceived ? 3 : 2}
                          />
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-[#18181b] truncate">
                              {inv.clientName}
                            </span>

                            {/* Badge */}
                            {isReceived ? (
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#d8f3e5] text-[#14532d]">
                                Recebido
                              </span>
                            ) : isOverdue ? (
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#ffdcd5] text-[#7f1d1d]">
                                Vencido
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#cff0f8] text-[#0c4a6e]">
                                Pendente
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#64748b] truncate mt-0.5">
                            {inv.description}
                          </p>

                          <div className="flex items-center gap-2 text-[11px] text-[#94a3b8] font-medium mt-1">
                            <Calendar className="w-3 h-3" />
                            <span>Vencimento: {inv.dueDate}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right Amount & Quick Action */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 self-end sm:self-center">
                        <span className="font-display font-extrabold text-sm sm:text-base text-[#18181b]">
                          {formatBRL(inv.amount)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {!isReceived ? (
                            <Button
                              variant="mint"
                              size="sm"
                              className="text-xs py-1.5 px-3 font-bold"
                              onClick={() => handleToggleStatus(inv.id)}
                            >
                              Marcar recebido
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-xs py-1.5 px-3"
                              onClick={() => handleToggleStatus(inv.id)}
                            >
                              Desfazer
                            </Button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingInvoice(inv);
                              setIsInvoiceModalOpen(true);
                            }}
                            className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                            title="Editar fatura"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#eef0f6] text-xs text-[#64748b] flex items-center justify-between">
            <span>Dica: Faturas recebidas atualizam sua meta em tempo real.</span>
            <span className="font-bold text-[#18181b]">
              {invoices.length} faturas registradas
            </span>
          </div>
        </div>
      </section>

      {/* Modais */}
      <GoalModal
        isOpen={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        currentGoal={monthlyGoal}
        currentMonthName={currentMonthName}
        onSaveGoal={setMonthlyGoal}
      />

      <InvoiceModal
        isOpen={isInvoiceModalOpen}
        onClose={() => setIsInvoiceModalOpen(false)}
        onSave={handleSaveInvoice}
        onDelete={handleDeleteInvoice}
        invoiceToEdit={editingInvoice}
      />
    </div>
  );
}
