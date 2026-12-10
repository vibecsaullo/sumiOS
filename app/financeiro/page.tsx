"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Target,
  Check,
  Edit2,
  Trash2,
  Calendar,
  CheckCircle2,
  Download,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PastelCard } from "@/components/ui/pastel-card";
import { ScrollReveal } from "@/components/motion";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { getOrgSwrCache, setOrgSwrCache } from "@/lib/cache/org-swr-cache";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Invoice,
  MonthlyRevenue,
  formatFinanceBRL,
} from "@/components/financeiro/types";
import dynamic from "next/dynamic";

const GoalModal = dynamic(
  () => import("@/components/financeiro/goal-modal").then((m) => m.GoalModal),
  { ssr: false }
);
import { syncStudioProjectsToInvoices } from "@/lib/finance/sync";
const InvoiceModal = dynamic(
  () => import("@/components/financeiro/invoice-modal").then((m) => m.InvoiceModal),
  { ssr: false }
);
import { StudioProject } from "@/components/estudio/types";

function getLocalTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildDefaultInvoices(): Invoice[] {
  return [];
}

function buildLast6MonthsBase(): MonthlyRevenue[] {
  const now = new Date();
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
      amount: 0,
      expenseAmount: 0,
      ...(offset === 0 ? { isCurrent: true } : {}),
    };
  });
}

type FilterTab = "all" | "received" | "pending" | "overdue" | "expense";

export default function FinanceiroPage() {
  const now = new Date();
  const currentMonthName = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(now);
  const currentYear = now.getFullYear();
  const currentMonthKey = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const todayStr = useMemo(() => getLocalTodayStr(), []);
  const { maskCurrency } = usePrivacy();
  const { activeOrganizationId } = useAuthProfile();
  const displayBRL = (val: number) => maskCurrency(formatFinanceBRL(val));

  const [invoices, setInvoices] = useState<Invoice[]>(
    () => getOrgSwrCache<Invoice[]>(activeOrganizationId, "financeiro_invoices") || buildDefaultInvoices()
  );
  const [hasLoaded, setHasLoaded] = useState(false);
  const [monthlyGoal, setMonthlyGoal] = useState<number | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<MonthlyRevenue | null>(null);
  const [knownClients, setKnownClients] = useState<string[]>([]);

  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Invoice | null>(null);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const confirm = useConfirm();

  const toggleInvoiceSelection = (id: string) => {
    setSelectedInvoiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkInvoiceStatus = (newStatus: "received" | "pending") => {
    const nowIso = new Date().toISOString();
    setInvoices((prev) =>
      prev.map((inv) =>
        selectedInvoiceIds.includes(inv.id)
          ? {
              ...inv,
              status: newStatus,
              receivedAt: newStatus === "received" ? inv.receivedAt || nowIso : undefined,
            }
          : inv
      )
    );
    showToast(`${selectedInvoiceIds.length} lançamento(s) atualizado(s).`);
    setSelectedInvoiceIds([]);
  };

  const handleBulkDeleteInvoices = async () => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja excluir ${selectedInvoiceIds.length} lançamento(s) selecionado(s)?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    setInvoices((prev) => prev.filter((inv) => !selectedInvoiceIds.includes(inv.id)));
    showToast(`${selectedInvoiceIds.length} lançamento(s) removido(s).`);
    setSelectedInvoiceIds([]);
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    const loadAndSync = () => {
      try {
        const savedGoal = localStorage.getItem("@sumios:finance-goal-v2");
        const savedClients = localStorage.getItem("@sumios:clients-v2");

        if (savedGoal !== null) {
          setMonthlyGoal(savedGoal ? parseInt(savedGoal, 10) : null);
        }
        const { invoices: syncedInvoices } = syncStudioProjectsToInvoices();
        setInvoices(syncedInvoices);
        setOrgSwrCache(activeOrganizationId, "financeiro_invoices", syncedInvoices);

        if (savedClients) {
          const parsedC = JSON.parse(savedClients);
          if (Array.isArray(parsedC)) {
            setKnownClients(
              parsedC
                .map((c: any) => c.name || c.contact)
                .filter((v: any) => typeof v === "string" && v.trim())
            );
          }
        }
      } catch {}
      setHasLoaded(true);
    };

    loadAndSync();
    // Garante que projetos do Postgres estejam hidratados mesmo sem visitar /estudio antes
    void fetch("/api/projetos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.projects)) {
          try {
            const rawLocal = localStorage.getItem("@sumios:studio-projects-v2");
            const localList: any[] = rawLocal ? JSON.parse(rawLocal) : [];
            const localById = new Map(
              Array.isArray(localList) ? localList.map((lp: any) => [lp.id, lp]) : []
            );
            const mapped = data.projects.map((p: any) => {
              const lm = localById.get(p.id);
              const amt = Number(p.amount) > 0 ? Number(p.amount) : Number(lm?.amount || 0);
              return {
                id: p.id,
                title: p.title,
                clientName: p.clientName || lm?.clientName || "",
                columnId: p.stageId || p.columnId || "iniciacao",
                projectType: p.projectType || lm?.projectType || "other",
                amount: amt,
                paidAmount: Number(p.paidAmount || lm?.paidAmount || 0),
                paymentStatus: p.paymentStatus || lm?.paymentStatus || "pendente",
                startDate: p.startDate || lm?.startDate || getLocalTodayStr(),
                dueDate: p.dueDate || lm?.dueDate || getLocalTodayStr(),
                deliverables: Array.isArray(lm?.deliverables) ? lm.deliverables : [],
                notes: lm?.notes || "",
                createdAt: p.createdAt,
                updatedAt: p.updatedAt,
              };
            });
            localStorage.setItem("@sumios:studio-projects-v2", JSON.stringify(mapped));
            const { invoices: syncedInvoices } = syncStudioProjectsToInvoices({ pruneMissing: true });
            setInvoices(syncedInvoices);
          } catch {}
        }
      })
      .catch(() => {});
    const onExternalSync = (ev?: Event) => {
      const detail = (ev as CustomEvent | undefined)?.detail;
      if (detail?.source === "finance-page") return;
      loadAndSync();
    };
    window.addEventListener("storage", onExternalSync);
    window.addEventListener("sumios:data-sync", onExternalSync);
    return () => {
      window.removeEventListener("storage", onExternalSync);
      window.removeEventListener("sumios:data-sync", onExternalSync);
    };
  }, []);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      const nextGoalStr = monthlyGoal !== null ? monthlyGoal.toString() : "";
      if (localStorage.getItem("@sumios:finance-goal-v2") !== nextGoalStr) {
        localStorage.setItem("@sumios:finance-goal-v2", nextGoalStr);
        window.dispatchEvent(
          new CustomEvent("sumios:data-sync", { detail: { scope: "finance", source: "finance-page" } })
        );
        if (typeof BroadcastChannel !== "undefined") {
          const ch = new BroadcastChannel("sumios-data-sync");
          ch.postMessage({ scope: "finance", ts: Date.now() });
          ch.close();
        }
        if (monthlyGoal !== null && monthlyGoal >= 0) {
          const now = new Date();
          const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
          void fetch("/api/leads/goals", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ yearMonth: ym, amountReais: monthlyGoal }),
          }).catch(() => {});
        }
      }
    } catch {}
  }, [monthlyGoal, hasLoaded]);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      const nextInvoicesStr = JSON.stringify(invoices);
      if (localStorage.getItem("@sumios:finance-invoices-v2") !== nextInvoicesStr) {
        localStorage.setItem("@sumios:finance-invoices-v2", nextInvoicesStr);
        window.dispatchEvent(
          new CustomEvent("sumios:data-sync", { detail: { scope: "finance", source: "finance-page" } })
        );
        if (typeof BroadcastChannel !== "undefined") {
          const ch = new BroadcastChannel("sumios-data-sync");
          ch.postMessage({ scope: "finance", ts: Date.now() });
          ch.close();
        }
      }
    } catch {}
  }, [invoices, hasLoaded]);

  const getEffectiveStatus = (inv: Invoice): "pending" | "received" | "overdue" => {
    if (inv.status === "received") return "received";
    if (inv.status === "overdue") return "overdue";
    if (inv.dueDate && inv.dueDate < todayStr) return "overdue";
    return "pending";
  };

  const getEntryMonthKey = (inv: Invoice): string => {
    if (inv.status === "received" && inv.receivedAt) {
      return inv.receivedAt.slice(0, 7);
    }
    return (inv.dueDate || "").slice(0, 7);
  };

  // Calculations
  const metrics = useMemo(() => {
    const incomes = invoices.filter((inv) => (inv.kind || "income") === "income");
    const expenses = invoices.filter((inv) => inv.kind === "expense");

    const receivedThisMonthList = incomes.filter(
      (inv) =>
        getEffectiveStatus(inv) === "received" &&
        getEntryMonthKey(inv) === currentMonthKey
    );
    const receivedThisMonth = receivedThisMonthList.reduce(
      (acc, inv) => acc + inv.amount,
      0
    );

    const expensesThisMonth = expenses
      .filter(
        (inv) =>
          getEffectiveStatus(inv) === "received" &&
          getEntryMonthKey(inv) === currentMonthKey
      )
      .reduce((acc, inv) => acc + inv.amount, 0);

    const netProfitThisMonth = receivedThisMonth - expensesThisMonth;

    const receivedInYear = incomes
      .filter(
        (inv) =>
          getEffectiveStatus(inv) === "received" &&
          getEntryMonthKey(inv).startsWith(String(currentYear))
      )
      .reduce((acc, inv) => acc + inv.amount, 0);

    const pendingIncomes = incomes.filter(
      (inv) => getEffectiveStatus(inv) === "pending"
    );
    const aReceber = pendingIncomes.reduce((acc, inv) => acc + inv.amount, 0);

    const overdueIncomes = incomes.filter(
      (inv) => getEffectiveStatus(inv) === "overdue"
    );
    const atrasado = overdueIncomes.reduce((acc, inv) => acc + inv.amount, 0);

    const totalExpensesPaid = expenses
      .filter((inv) => getEffectiveStatus(inv) === "received")
      .reduce((acc, inv) => acc + inv.amount, 0);

    let goalPercent = 0;
    let goalDifference = 0;
    if (monthlyGoal && monthlyGoal > 0) {
      goalPercent = Math.min(100, Math.round((receivedThisMonth / monthlyGoal) * 100));
      goalDifference = monthlyGoal - receivedThisMonth;
    }

    return {
      receivedThisMonth,
      receivedCount: receivedThisMonthList.length,
      expensesThisMonth,
      netProfitThisMonth,
      receivedInYear,
      aReceber,
      pendingCount: pendingIncomes.length,
      atrasado,
      overdueCount: overdueIncomes.length,
      totalExpensesPaid,
      goalPercent,
      goalDifference,
    };
  }, [invoices, monthlyGoal, currentMonthKey, currentYear, todayStr]);

  // 6-Month Chart Data (Income vs Expense)
  const historicMonths = useMemo(() => {
    const base = buildLast6MonthsBase();
    return base.map((m) => {
      const monthIncome = invoices
        .filter(
          (inv) =>
            (inv.kind || "income") === "income" &&
            getEffectiveStatus(inv) === "received" &&
            getEntryMonthKey(inv) === m.month
        )
        .reduce((acc, inv) => acc + inv.amount, 0);

      const monthExpense = invoices
        .filter(
          (inv) =>
            inv.kind === "expense" &&
            getEffectiveStatus(inv) === "received" &&
            getEntryMonthKey(inv) === m.month
        )
        .reduce((acc, inv) => acc + inv.amount, 0);

      return { ...m, amount: monthIncome, expenseAmount: monthExpense };
    });
  }, [invoices, todayStr]);

  const maxMonthAmount = useMemo(() => {
    return Math.max(
      ...historicMonths.map((m) => Math.max(m.amount, m.expenseAmount || 0)),
      monthlyGoal || 0,
      1000
    );
  }, [historicMonths, monthlyGoal]);

  // Donut Chart Segments & Top Clients
  const donutData = useMemo(() => {
    const segments = [
      { label: "Recebido", value: metrics.receivedThisMonth, color: "#16a34a" },
      { label: "A Receber", value: metrics.aReceber, color: "#0284c7" },
      { label: "Atrasado", value: metrics.atrasado, color: "#ff6b3d" },
      { label: "Despesas", value: metrics.expensesThisMonth, color: "#6c63ff" },
    ];
    const total = segments.reduce((acc, s) => acc + s.value, 0);
    return { segments, total };
  }, [metrics]);

  const topClients = useMemo(() => {
    const map: Record<string, number> = {};
    for (const inv of invoices) {
      if ((inv.kind || "income") !== "income") continue;
      if (getEffectiveStatus(inv) !== "received") continue;
      const key = inv.clientName || "Cliente";
      map[key] = (map[key] || 0) + inv.amount;
    }
    const sorted = Object.entries(map)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 4);
    const maxVal = sorted[0]?.total || 1;
    return { items: sorted, maxVal };
  }, [invoices, todayStr]);

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        const effStatus = getEffectiveStatus(inv);
        const isExp = inv.kind === "expense";
        if (filterTab === "expense" && !isExp) return false;
        if (filterTab === "received" && (isExp || effStatus !== "received")) return false;
        if (filterTab === "pending" && (isExp || effStatus !== "pending")) return false;
        if (filterTab === "overdue" && (isExp || effStatus !== "overdue")) return false;

        if (!q) return true;
        return (
          inv.clientName.toLowerCase().includes(q) ||
          inv.description.toLowerCase().includes(q) ||
          (inv.category && inv.category.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || ""));
  }, [invoices, filterTab, searchQuery, todayStr]);

  // Handlers
  const handleToggleStatus = (invoiceId: string) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const nextStatus = inv.status === "received" ? "pending" : "received";
        return {
          ...inv,
          status: nextStatus,
          receivedAt: nextStatus === "received" ? new Date().toISOString() : undefined,
        };
      })
    );
  };

  const handleSaveInvoice = (data: Omit<Invoice, "id"> & { id?: string }) => {
    if (data.id) {
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === data.id ? { ...inv, ...data } : inv))
      );
      showToast("Lançamento atualizado!");
    } else {
      const newInv: Invoice = {
        ...data,
        id: `inv-${Date.now()}`,
      };
      setInvoices((prev) => [newInv, ...prev]);
      showToast("Lançamento adicionado!");
    }
  };

  const confirmDeleteInvoice = () => {
    if (!deleteConfirm) return;
    setInvoices((prev) => prev.filter((inv) => inv.id !== deleteConfirm.id));
    setDeleteConfirm(null);
    showToast("Lançamento removido.");
  };

  const handleSyncFromProjects = () => {
    try {
      const { invoices: syncedInvoices, projects, addedCount } =
        syncStudioProjectsToInvoices();
      if (projects.length === 0) {
        showToast("Nenhum projeto encontrado no Estúdio.");
        return;
      }
      setInvoices(syncedInvoices);
      if (addedCount === 0) {
        showToast("Todos os projetos já estão sincronizados no Financeiro.");
        return;
      }
      showToast(
        `${addedCount} ${addedCount === 1 ? "projeto sincronizado" : "projetos sincronizados"}!`
      );
    } catch {
      showToast("Erro ao sincronizar projetos.");
    }
  };

  const handleExportCSV = () => {
    const header = ["Tipo", "Cliente/Fornecedor", "Descrição", "Categoria", "Vencimento", "Status", "Valor (R$)"];
    const rows = filteredInvoices.map((inv) => [
      inv.kind === "expense" ? "Despesa" : "Entrada",
      `"${(inv.clientName || "").replace(/"/g, '""')}"`,
      `"${(inv.description || "").replace(/"/g, '""')}"`,
      `"${(inv.category || "").replace(/"/g, '""')}"`,
      inv.dueDate,
      getEffectiveStatus(inv),
      inv.amount.toFixed(2).replace(".", ","),
    ]);
    const csv = [header.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `financeiro-sumios-${currentMonthKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Extrato CSV exportado!");
  };

  // SVG Donut math
  const donutRadius = 42;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let accumulatedOffset = 0;

  return (
    <div className="space-y-8 pb-12 select-none">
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
            Quanto entrou, quanto sai, lucros e previsões do estúdio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            icon={<RefreshCw className="w-4 h-4 text-[#475569]" strokeWidth={1.8} />}
            onClick={handleSyncFromProjects}
          >
            Sincronizar Projetos
          </Button>
          <Button
            variant="secondary"
            icon={<Download className="w-4 h-4 text-[#475569]" strokeWidth={1.8} />}
            onClick={handleExportCSV}
          >
            Exportar CSV
          </Button>
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
            onClick={() => {
              setEditingInvoice(null);
              setIsInvoiceModalOpen(true);
            }}
          >
            Novo lançamento
          </Button>
        </div>
      </div>

      {/* 2. Bloco de Destaque Superior & Widget de Meta */}
      <ScrollReveal>
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 py-2">
          <div>
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#94a3b8] block">
              RECEBIDO EM {currentMonthName.toUpperCase()}
            </span>
            <div className="font-display text-4xl sm:text-[52px] font-extrabold text-[#18181b] leading-tight my-1 tabular-nums">
              <AnimatedNumber
                value={metrics.receivedThisMonth}
                format={(v) => formatFinanceBRL(Math.round(v))}
              />
            </div>
            <p className="text-xs text-[#64748b] font-semibold">
              {metrics.receivedCount === 0
                ? "Nenhuma parcela recebida neste mês ainda"
                : `${metrics.receivedCount} ${
                    metrics.receivedCount === 1 ? "parcela recebida" : "parcelas recebidas"
                  }`}{" "}
              · Lucro líquido:{" "}
              <span
                className={`tabular-nums ${
                  metrics.netProfitThisMonth >= 0 ? "text-[#16a34a]" : "text-red-500"
                }`}
              >
                <AnimatedNumber
                  value={metrics.netProfitThisMonth}
                  format={(v) => formatFinanceBRL(Math.round(v))}
                />
              </span>
            </p>
          </div>

        {/* Widget de Meta Mensal */}
        <div className="w-full lg:max-w-xl">
          {monthlyGoal === null || monthlyGoal === 0 ? (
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
            <div className="bg-white border border-[#eef0f6] rounded-[28px] sm:rounded-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm group hover:border-[#6c63ff]/30 transition-all">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center shadow-2xs shrink-0">
                  <Target className="w-5 h-5" strokeWidth={2} />
                </div>

                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="font-extrabold text-[#18181b]">
                      Meta: {displayBRL(monthlyGoal)}
                    </span>
                    <span className="font-bold text-[#6c63ff]">
                      {metrics.goalPercent}% atingido
                    </span>
                  </div>

                  <div className="w-full h-2 bg-[#f1effe] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#6c63ff] rounded-full transition-all duration-500"
                      style={{ width: `${metrics.goalPercent}%` }}
                    />
                  </div>

                  <p className="text-[11px] text-[#64748b] font-semibold mt-1.5 truncate">
                    {metrics.goalDifference > 0
                      ? `Faltam ${displayBRL(metrics.goalDifference)} de ${displayBRL(monthlyGoal)}`
                      : `Meta batida com ${displayBRL(Math.abs(metrics.goalDifference))} além!`}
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
      </ScrollReveal>

      {/* 3. Signature Pastel Metric Cards (4 KPIs) */}
      <ScrollReveal delay={0.05}>
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <PastelCard
            variant="mint"
            label={`RECEBIDO EM ${currentYear}`}
            value={
              <AnimatedNumber
                value={metrics.receivedInYear}
                format={(v) => formatFinanceBRL(Math.round(v))}
              />
            }
            footerText="Total acumulado no ano"
          />

          <PastelCard
            variant="ice"
            label="A RECEBER"
            value={
              <AnimatedNumber
                value={metrics.aReceber}
                format={(v) => formatFinanceBRL(Math.round(v))}
              />
            }
            footerText={
              metrics.aReceber === 0
                ? "Nada em aberto no momento"
                : `${metrics.pendingCount} ${
                    metrics.pendingCount === 1 ? "parcela futura" : "parcelas futuras"
                  }`
            }
          />

          <PastelCard
            variant="coral"
            label="ATRASADO"
            value={
              <AnimatedNumber
                value={metrics.atrasado}
                format={(v) => formatFinanceBRL(Math.round(v))}
              />
            }
            footerText={
              metrics.atrasado === 0
                ? "Nenhuma parcela vencida"
                : `${metrics.overdueCount} ${
                    metrics.overdueCount === 1 ? "cobrança vencida" : "cobranças vencidas"
                  }`
            }
          />

          <PastelCard
            variant="lavender"
            label="DESPESAS DO MÊS"
            value={
              <AnimatedNumber
                value={metrics.expensesThisMonth}
                format={(v) => formatFinanceBRL(Math.round(v))}
              />
            }
            footerText={`Lucro líquido: ${displayBRL(metrics.netProfitThisMonth)}`}
          />
        </section>
      </ScrollReveal>

      {/* 4. Gráficos Analíticos (Barras 6 Meses + Donut + Top Clientes) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Gráfico 1: Receita vs Despesas (Últimos 6 Meses) */}
        <div className="lg:col-span-7 rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 bg-white border border-[#eef0f6] flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b] tracking-tight">
                  Entradas vs Despesas
                </h3>
                <p className="text-xs text-[#64748b] mt-0.5">Últimos 6 meses</p>
              </div>

              <div className="flex items-center gap-3 text-[11px] font-bold">
                <span className="flex items-center gap-1.5 text-[#18181b]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#6c63ff]" />
                  Recebido
                </span>
                <span className="flex items-center gap-1.5 text-[#64748b]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#ff6b3d]" />
                  Despesas
                </span>
              </div>
            </div>

            <div className="h-7 mt-3">
              {hoveredMonth ? (
                <div className="text-xs font-bold text-[#6c63ff] inline-flex items-center gap-3 bg-[#f1effe] px-3 py-1 rounded-full">
                  <span>
                    {hoveredMonth.label}/{hoveredMonth.year}:
                  </span>
                  <span className="text-[#16a34a]">
                    +{displayBRL(hoveredMonth.amount)}
                  </span>
                  <span className="text-[#ff6b3d]">
                    -{displayBRL(hoveredMonth.expenseAmount || 0)}
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-[#94a3b8]">
                  Passe o cursor sobre os meses para detalhes
                </span>
              )}
            </div>
          </div>

          <div className="pt-4">
            <div className="flex items-end justify-between gap-3 h-40 border-b border-[#eef0f6] pb-2">
              {historicMonths.map((m) => {
                const incPct = Math.max(6, Math.round((m.amount / maxMonthAmount) * 100));
                const expPct = Math.max(
                  m.expenseAmount ? 6 : 0,
                  Math.round(((m.expenseAmount || 0) / maxMonthAmount) * 100)
                );
                const isHov = hoveredMonth?.month === m.month;

                return (
                  <div
                    key={m.month}
                    onMouseEnter={() => setHoveredMonth(m)}
                    onMouseLeave={() => setHoveredMonth(null)}
                    className="flex-1 flex flex-col items-center gap-2 cursor-pointer"
                  >
                    <div className="w-full h-32 flex items-end justify-center gap-1">
                      <div
                        className={`w-4 sm:w-5 rounded-t-full transition-all duration-300 ${
                          m.isCurrent
                            ? "bg-[#6c63ff] shadow-md shadow-[#6c63ff]/25"
                            : isHov
                            ? "bg-[#6c63ff]/80"
                            : "bg-[#dcd6fe]"
                        }`}
                        style={{ height: `${incPct}%` }}
                      />
                      {expPct > 0 && (
                        <div
                          className="w-2.5 sm:w-3 rounded-t-full bg-[#ff6b3d]/85 transition-all duration-300"
                          style={{ height: `${expPct}%` }}
                        />
                      )}
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        m.isCurrent ? "text-[#6c63ff]" : "text-[#64748b]"
                      }`}
                    >
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#64748b] font-medium pt-3">
              <span>Mês atual: {currentMonthName}</span>
              <span>
                Média entradas:{" "}
                <strong className="text-[#18181b]">
                  {displayBRL(
                    Math.round(
                      historicMonths.reduce((acc, m) => acc + m.amount, 0) / 6
                    )
                  )}
                </strong>
                /mês
              </span>
            </div>
          </div>
        </div>

        {/* Gráfico 2: Distribuição Donut + Top Clientes */}
        <div className="lg:col-span-5 rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 bg-white border border-[#eef0f6] flex flex-col justify-between gap-5 shadow-sm">
          <div>
            <h3 className="text-lg font-extrabold text-[#18181b] tracking-tight">
              Distribuição & Top Clientes
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Composição do caixa e maiores pagadores
            </p>
          </div>

          {/* SVG Donut */}
          <div className="flex items-center gap-5">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r={donutRadius}
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="12"
                />
                {donutData.total > 0 &&
                  donutData.segments.map((seg) => {
                    if (seg.value <= 0) return null;
                    const dash = (seg.value / donutData.total) * donutCircumference;
                    const offset = accumulatedOffset;
                    accumulatedOffset += dash;
                    return (
                      <circle
                        key={seg.label}
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth="12"
                        strokeDasharray={`${dash} ${donutCircumference}`}
                        strokeDashoffset={-offset}
                        strokeLinecap="round"
                      />
                    );
                  })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] font-bold uppercase text-[#94a3b8]">
                  Total
                </span>
                <span className="text-xs font-extrabold text-[#18181b]">
                  {displayBRL(donutData.total)}
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 text-xs">
              {donutData.segments.map((seg) => (
                <div key={seg.label} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[#475569] font-semibold">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    {seg.label}
                  </span>
                  <span className="font-bold text-[#18181b]">
                    {displayBRL(seg.value)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Top Clientes */}
          <div className="pt-3 border-t border-[#eef0f6] space-y-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] block">
              Top Clientes (Recebidos)
            </span>
            {topClients.items.length === 0 ? (
              <p className="text-xs text-[#64748b]">Nenhum recebimento confirmado ainda.</p>
            ) : (
              topClients.items.map((c) => {
                const pct = Math.round((c.total / topClients.maxVal) * 100);
                return (
                  <div key={c.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#18181b] truncate">{c.name}</span>
                      <span className="font-extrabold text-[#14532d]">
                        {displayBRL(c.total)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#f1f5f9] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#16a34a] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* 5. Extrato & Lançamentos */}
      <section className="rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 bg-white border border-[#eef0f6] space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-lg font-extrabold text-[#18181b] tracking-tight">
              Extrato de Lançamentos
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Faturas a receber, recebidas, vencidas e despesas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente ou descrição..."
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-9 pr-4 py-2 text-xs text-[#18181b] outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 bg-[#f4f5f9] p-1 rounded-full">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "received", label: "Recebidos" },
                  { id: "pending", label: "A Receber" },
                  { id: "overdue", label: "Atrasados" },
                  { id: "expense", label: "Despesas" },
                ] as { id: FilterTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    filterTab === t.id
                      ? "bg-[#6c63ff] text-white shadow-xs"
                      : "text-[#64748b] hover:text-[#18181b]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#eef0f6] max-h-[420px] overflow-y-auto no-scrollbar">
          {filteredInvoices.length === 0 ? (
            <div className="py-12 text-center">
              <div className="inline-flex p-3 rounded-full bg-[#d8f3e5] text-[#14532d] mb-2">
                <CheckCircle2 className="w-5 h-5 text-[#16a34a]" />
              </div>
              <p className="text-sm font-bold text-[#18181b]">
                Nenhum lançamento encontrado.
              </p>
              <p className="text-xs text-[#64748b] mt-0.5">
                Ajuste os filtros ou adicione um novo lançamento.
              </p>
            </div>
          ) : (
            filteredInvoices.map((inv) => {
              const effStatus = getEffectiveStatus(inv);
              const isReceived = effStatus === "received";
              const isOverdue = effStatus === "overdue";
              const isExpense = inv.kind === "expense";

              const isSelected = selectedInvoiceIds.includes(inv.id);

              return (
                <div
                  key={inv.id}
                  className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group hover:bg-[#f8f9fc] px-2 rounded-[16px] transition-colors ${
                    isSelected ? "bg-[#f1effe]/60" : ""
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleInvoiceSelection(inv.id)}
                      title={isSelected ? "Desmarcar" : "Selecionar"}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-1 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                          : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                      }`}
                    >
                      <Check className="w-3 h-3" strokeWidth={2.5} />
                    </button>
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
                          : "Marcar como pago/recebido"
                      }
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={isReceived ? 3 : 2} />
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isExpense
                              ? "bg-[#ffdcd5] text-[#7f1d1d]"
                              : "bg-[#f1effe] text-[#6c63ff]"
                          }`}
                        >
                          {isExpense ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownLeft className="w-3 h-3" />
                          )}
                          {isExpense ? "Despesa" : "Entrada"}
                        </span>

                        <span className="font-bold text-sm text-[#18181b] truncate">
                          {inv.clientName}
                        </span>

                        {isReceived ? (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#d8f3e5] text-[#14532d]">
                            {isExpense ? "Pago" : "Recebido"}
                          </span>
                        ) : isOverdue ? (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#ffdcd5] text-[#7f1d1d]">
                            Vencido
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#cff0f8] text-[#0c4a6e]">
                            {isExpense ? "A Pagar" : "Pendente"}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#64748b] truncate mt-0.5">
                        {inv.description} {inv.category ? `· ${inv.category}` : ""}
                      </p>

                      <div className="flex items-center gap-2 text-[11px] text-[#94a3b8] font-medium mt-1">
                        <Calendar className="w-3 h-3" />
                        <span>
                          Vencimento: {inv.dueDate ? inv.dueDate.split("-").reverse().join("/") : "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 self-end sm:self-center">
                    <span
                      className={`font-display font-extrabold text-sm sm:text-base ${
                        isExpense ? "text-red-600" : "text-[#18181b]"
                      }`}
                    >
                      {isExpense ? "-" : ""}
                      {displayBRL(inv.amount)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={isReceived ? "ghost" : "mint"}
                        size="sm"
                        className="text-xs py-1.5 px-3 font-bold"
                        onClick={() => handleToggleStatus(inv.id)}
                      >
                        {isReceived ? "Desfazer" : isExpense ? "Marcar pago" : "Marcar recebido"}
                      </Button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingInvoice(inv);
                          setIsInvoiceModalOpen(true);
                        }}
                        className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                        title="Editar"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteConfirm(inv)}
                        className="w-7 h-7 rounded-full hover:bg-red-50 text-[#64748b] hover:text-red-500 flex items-center justify-center transition-colors cursor-pointer"
                        title="Excluir"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="pt-3 border-t border-[#eef0f6] text-xs text-[#64748b] flex items-center justify-between">
          <span>Vencimentos anteriores a hoje são marcados como atrasados automaticamente.</span>
          <span className="font-bold text-[#18181b]">
            {filteredInvoices.length} {filteredInvoices.length === 1 ? "lançamento" : "lançamentos"}
          </span>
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
        onDelete={(id) => {
          const target = invoices.find((i) => i.id === id);
          if (target) setDeleteConfirm(target);
        }}
        invoiceToEdit={editingInvoice}
        knownClients={knownClients}
      />

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 select-none">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
            onClick={() => setDeleteConfirm(null)}
          />
          <div className="relative w-full max-w-sm bg-white border border-[#eef0f6] rounded-[26px] p-6 shadow-2xl z-10 animate-scale-in text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#18181b]">Tem certeza?</h3>
              <p className="text-xs text-[#64748b] break-words">
                Deseja excluir o lançamento de{" "}
                <span className="font-semibold text-[#18181b]">{deleteConfirm.clientName}</span>?
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteConfirm(null)}>
                Não
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="!bg-red-500 hover:!bg-red-600"
                onClick={confirmDeleteInvoice}
              >
                Sim, excluir
              </Button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#18181b] text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl border border-white/10">
          {toastMsg}
        </div>
      )}

      <BulkActionBar
        selectedCount={selectedInvoiceIds.length}
        totalCount={filteredInvoices.length}
        onSelectAll={() => setSelectedInvoiceIds(filteredInvoices.map((i) => i.id))}
        onClear={() => setSelectedInvoiceIds([])}
      >
        <button
          type="button"
          onClick={() => handleBulkInvoiceStatus("received")}
          className="px-3 py-1.5 rounded-full bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Marcar recebido</span>
        </button>
        <button
          type="button"
          onClick={() => handleBulkInvoiceStatus("pending")}
          className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          Marcar pendente
        </button>
        <button
          type="button"
          onClick={handleBulkDeleteInvoices}
          className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Excluir</span>
        </button>
      </BulkActionBar>
    </div>
  );
}
