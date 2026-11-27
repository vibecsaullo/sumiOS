"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Target,
  CheckCircle2,
  Calendar,
  Clock,
  AlertTriangle,
  ArrowUpRight,
  TrendingUp,
  DollarSign,
  Check,
  Edit2,
  Trash2,
  MoreVertical,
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

const HISTORIC_MONTHS: MonthlyRevenue[] = [
  { month: "2026-05", year: 2026, label: "Mai", amount: 4800 },
  { month: "2026-06", year: 2026, label: "Jun", amount: 7200 },
  { month: "2026-07", year: 2026, label: "Jul", amount: 5500 },
  { month: "2026-08", year: 2026, label: "Ago", amount: 8900 },
  { month: "2026-09", year: 2026, label: "Set", amount: 6400 },
  { month: "2026-10", year: 2026, label: "Out", amount: 0, isCurrent: true },
];

export default function FinanceiroPage() {
  const currentMonthName = "outubro";
  const currentYear = 2026;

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
    // Current month received
    const receivedThisMonthInvoices = invoices.filter(
      (inv) => inv.status === "received"
    );
    const receivedThisMonth = receivedThisMonthInvoices.reduce(
      (acc, inv) => acc + inv.amount,
      0
    );

    // Total in Year 2026 (including historical prior months + this month's received)
    const priorMonthsTotal = HISTORIC_MONTHS.slice(0, 5).reduce(
      (acc, m) => acc + m.amount,
      0
    );
    const receivedInYear = priorMonthsTotal + receivedThisMonth;

    // A Receber (pending)
    const pendingInvoices = invoices.filter((inv) => inv.status === "pending");
    const aReceber = pendingInvoices.reduce((acc, inv) => acc + inv.amount, 0);

    // Atrasado (overdue)
    const overdueInvoices = invoices.filter((inv) => inv.status === "overdue");
    const atrasado = overdueInvoices.reduce((acc, inv) => acc + inv.amount, 0);

    // Goal calculation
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
          <h1 className="text-[34px] font-bold tracking-tight text-white leading-tight font-display">
            Financeiro
          </h1>
          <p className="text-[#a1a1aa] text-[15px] font-medium mt-1">
            Quanto entrou, quanto falta e o que vence.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
            onClick={() => {
              setEditingInvoice(null);
              setIsInvoiceModalOpen(true);
            }}
          >
            Novo recebimento
          </Button>
        </div>
      </div>

      {/* 2. Bloco de Destaque Superior & Widget de Meta (Requisito Crítico) */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 py-4">
        {/* Métrica Gigante */}
        <div>
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#a1a1aa] block">
            RECEBIDO EM {currentMonthName.toUpperCase()}
          </span>
          <div className="font-display text-4xl sm:text-[52px] font-extrabold text-white leading-tight my-1">
            {formatBRL(metrics.receivedThisMonth)}
          </div>
          <p className="text-xs text-[#a1a1aa] font-medium">
            {metrics.receivedCount === 0
              ? "Nenhuma parcela recebida neste mês ainda"
              : `${metrics.receivedCount} ${
                  metrics.receivedCount === 1
                    ? "parcela recebida"
                    : "parcelas recebidas"
                }`}
          </p>
        </div>

        {/* Widget de Meta Mensal Interativa */}
        <div className="w-full lg:max-w-xl">
          {monthlyGoal === null || monthlyGoal === 0 ? (
            /* Estado Sem Meta Definida */
            <div className="bg-[#18191e] border border-white/10 rounded-full px-5 py-3.5 flex items-center justify-between gap-4 shadow-lg hover:border-white/20 transition-all">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[#a1a1aa] shrink-0">
                  <Target className="w-4 h-4 text-white" strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-[13px] font-semibold text-white truncate">
                    Quer uma meta para {currentMonthName}?
                  </h4>
                  <p className="text-[11.5px] text-[#71717a] truncate mt-0.5">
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
            <div className="bg-[#18191e] border border-white/10 rounded-[28px] sm:rounded-full px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl group hover:border-white/20 transition-all">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-pastel-mint text-pastel-mint-text flex items-center justify-center shadow-sm shrink-0">
                  <Target className="w-5 h-5" strokeWidth={2} />
                </div>

                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center justify-between gap-2 text-xs mb-1">
                    <span className="font-bold text-white">
                      Meta: {formatBRL(monthlyGoal)}
                    </span>
                    <span className="font-semibold text-pastel-mint-accent">
                      {metrics.goalPercent}% atingido
                    </span>
                  </div>

                  {/* Barra de progresso suave */}
                  <div className="w-full h-1.5 bg-black/30 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-pastel-mint-accent rounded-full transition-all duration-500"
                      style={{ width: `${metrics.goalPercent}%` }}
                    />
                  </div>

                  <p className="text-[11px] text-[#a1a1aa] font-medium mt-1 truncate">
                    {metrics.goalDifference > 0
                      ? `Faltam ${formatBRL(metrics.goalDifference)} de ${formatBRL(monthlyGoal)}`
                      : `Meta batida com ${formatBRL(Math.abs(metrics.goalDifference))} além! 🎉`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsGoalModalOpen(true)}
                className="self-end sm:self-center text-xs font-semibold px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-[#a1a1aa] hover:text-white transition-colors cursor-pointer shrink-0"
              >
                Editar meta
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Os Três Signature Pastel Metric Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Cartão 1: Menta Pastel - Recebido no Ano */}
        <PastelCard
          variant="mint"
          label={`RECEBIDO EM ${currentYear}`}
          value={formatBRL(metrics.receivedInYear)}
          footerText="Total acumulado no ano"
        />

        {/* Cartão 2: Azul Gelo Pastel - A Receber */}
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

        {/* Cartão 3: Salmão Pastel - Atrasado */}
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
        <div className="lg:col-span-5 rounded-[24px] sm:rounded-[28px] p-4 sm:p-7 bg-[#18191e] border border-white/10 flex flex-col justify-between min-h-[340px] sm:min-h-[360px] shadow-lg">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight">
                  Faturamento
                </h3>
                <p className="text-xs text-[#71717a] mt-0.5">Últimos 6 meses</p>
              </div>

              <div className="text-right">
                <span className="font-display text-2xl font-extrabold text-white">
                  {formatBRL(
                    updatedHistoricMonths.reduce((acc, m) => acc + m.amount, 0)
                  )}
                </span>
                <span className="block text-[11px] text-[#71717a] font-medium">
                  Total faturado
                </span>
              </div>
            </div>

            {/* Hover details pill */}
            <div className="h-6 mt-3">
              {hoveredMonth ? (
                <div className="text-xs font-semibold text-pastel-mint inline-flex items-center gap-1.5 animate-fade-in">
                  <span>{hoveredMonth.label}/2026:</span>
                  <span className="font-bold">{formatBRL(hoveredMonth.amount)}</span>
                </div>
              ) : (
                <span className="text-[11px] text-[#71717a]">
                  Passe o cursor sobre os meses para detalhes
                </span>
              )}
            </div>
          </div>

          {/* Gráfico de Colunas Minimalista */}
          <div className="pt-6">
            <div className="flex items-end justify-between gap-3 h-36 border-b border-white/[0.08] pb-2">
              {updatedHistoricMonths.map((m) => {
                const heightPercent = Math.max(
                  6,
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
                          ? "bg-pastel-mint-accent shadow-glow"
                          : isHovered
                          ? "bg-white/40"
                          : "bg-white/10 group-hover:bg-white/25"
                      }`}
                      style={{ height: `${heightPercent}%` }}
                    />
                    <span
                      className={`text-xs font-semibold transition-colors ${
                        m.isCurrent
                          ? "text-pastel-mint-accent font-bold"
                          : isHovered
                          ? "text-white"
                          : "text-[#71717a]"
                      }`}
                    >
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#71717a] pt-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-pastel-mint-accent" />
                Mês atual ({currentMonthName})
              </span>
              <span>Média: {formatBRL(
                Math.round(
                  updatedHistoricMonths.reduce((acc, m) => acc + m.amount, 0) / 6
                )
              )}/mês</span>
            </div>
          </div>
        </div>

        {/* Painel 2: Próximos Recebimentos */}
        <div className="lg:col-span-7 rounded-[24px] sm:rounded-[28px] p-4 sm:p-7 bg-[#18191e] border border-white/10 flex flex-col justify-between min-h-[340px] sm:min-h-[360px] shadow-lg">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div>
                <h3 className="text-lg font-bold text-white tracking-tight">
                  Próximos recebimentos
                </h3>
                <p className="text-xs text-[#71717a] mt-0.5">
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
            <div className="divide-y divide-white/[0.04] max-h-[320px] overflow-y-auto no-scrollbar">
              {invoices.length === 0 ? (
                <div className="py-12 text-center">
                  <div className="inline-flex p-3 rounded-full bg-pastel-mint text-pastel-mint-text mb-2">
                    <CheckCircle2 className="w-5 h-5 text-pastel-mint-accent" />
                  </div>
                  <p className="text-sm font-semibold text-white">
                    Tudo recebido por aqui.
                  </p>
                  <p className="text-xs text-[#71717a] mt-0.5">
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
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group hover:bg-white/[0.02] px-2 rounded-[16px] transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {/* Status Icon */}
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(inv.id)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-transform active:scale-90 ${
                            isReceived
                              ? "bg-pastel-mint text-pastel-mint-text"
                              : isOverdue
                              ? "bg-pastel-coral/20 text-pastel-coral-accent border border-pastel-coral/30"
                              : "bg-white/5 border border-white/10 text-[#71717a] hover:text-white"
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
                            <span className="font-semibold text-sm text-white truncate">
                              {inv.clientName}
                            </span>

                            {/* Badge */}
                            {isReceived ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pastel-mint text-pastel-mint-text">
                                Recebido
                              </span>
                            ) : isOverdue ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pastel-coral text-pastel-coral-text">
                                Vencido
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pastel-ice text-pastel-ice-text">
                                Pendente
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#a1a1aa] truncate mt-0.5">
                            {inv.description}
                          </p>

                          <div className="flex items-center gap-2 text-[11px] text-[#71717a] mt-1">
                            <Calendar className="w-3 h-3" />
                            <span>Vencimento: {inv.dueDate}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right Amount & Quick Action */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 self-end sm:self-center">
                        <span className="font-display font-bold text-sm sm:text-base text-white">
                          {formatBRL(inv.amount)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {!isReceived ? (
                            <Button
                              variant="mint"
                              size="sm"
                              className="text-xs py-1.5 px-3"
                              onClick={() => handleToggleStatus(inv.id)}
                            >
                              Marcar recebido
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-xs py-1.5 px-3 text-[#71717a]"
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
                            className="w-7 h-7 rounded-full hover:bg-white/10 text-[#71717a] hover:text-white flex items-center justify-center transition-colors"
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

          <div className="pt-3 border-t border-white/[0.06] text-xs text-[#71717a] flex items-center justify-between">
            <span>Dica: Faturas recebidas atualizam sua meta em tempo real.</span>
            <span className="font-semibold text-white">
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
