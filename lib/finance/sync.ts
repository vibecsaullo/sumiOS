import type { Invoice } from "@/components/financeiro/types";
import type { StudioProject } from "@/components/estudio/types";
import { formatYmInTz, getCurrentYmInTz, getTodayYmdInTz } from "@/lib/date/timezone";

export const INVOICES_KEY = "@sumios:finance-invoices-v2";
export const PROJECTS_KEY = "@sumios:studio-projects-v2";
export const FINANCE_GOAL_KEY = "@sumios:finance-goal-v2";

export function getLocalTodayStr(): string {
  return getTodayYmdInTz();
}

export function getCurrentMonthKey(): string {
  return getCurrentYmInTz();
}

export function formatShortBRL(value: number): string {
  const safe = value || 0;
  const hasCents = Math.round(Math.abs(safe % 1) * 100) !== 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

/**
 * Sincroniza automaticamente os projetos do Estúdio (@sumios:studio-projects-v2)
 * com os lançamentos do Financeiro (@sumios:finance-invoices-v2).
 * Cria faturas pendentes/recebidas para novos projetos e atualiza valores/clientes
 * sem sobrescrever baixas manuais já registradas no Financeiro.
 */
export function syncStudioProjectsToInvoices(options?: {
  pruneMissing?: boolean;
}): {
  invoices: Invoice[];
  projects: StudioProject[];
  addedCount: number;
} {
  const todayStr = getLocalTodayStr();
  let projects: StudioProject[] = [];
  let invoices: Invoice[] = [];

  if (typeof window === "undefined") {
    return { invoices, projects, addedCount: 0 };
  }

  try {
    const rawProj = localStorage.getItem(PROJECTS_KEY);
    const parsedProj = rawProj ? JSON.parse(rawProj) : [];
    if (Array.isArray(parsedProj)) projects = parsedProj;
  } catch {}

  try {
    const rawInv = localStorage.getItem(INVOICES_KEY);
    const parsedInv = rawInv ? JSON.parse(rawInv) : [];
    if (Array.isArray(parsedInv)) invoices = parsedInv;
  } catch {}

  const projectById = new Map(projects.map((p) => [p.id, p]));
  let changed = false;
  let addedCount = 0;

  // Só remove faturas auto-geradas quando houver lista completa autoritativa de projetos
  const shouldPrune = Boolean(options?.pruneMissing) && projects.length > 0;
  const cleanedInvoices = shouldPrune
    ? invoices.filter((inv) => {
        if (inv.id.startsWith("inv-proj-") && inv.sourceProjectId) {
          const stillExists = projectById.has(inv.sourceProjectId);
          if (!stillExists) {
            changed = true;
            return false;
          }
        }
        return true;
      })
    : invoices;

  // Atualizar faturas auto-geradas existentes caso o projeto tenha mudado valor/título/status pago
  const updatedInvoices = cleanedInvoices.map((inv) => {
    if (!inv.sourceProjectId) return inv;
    const proj = projectById.get(inv.sourceProjectId);
    if (!proj) return inv;

    const expectedDesc = `Projeto: ${proj.title}`;
    const expectedClient = proj.clientName || "Cliente";
    const expectedAmount = proj.amount || 0;
    const expectedDue = proj.dueDate || inv.dueDate || todayStr;
    const shouldBeReceived = proj.paymentStatus === "pago" && inv.status !== "received";

    if (
      inv.description !== expectedDesc ||
      inv.clientName !== expectedClient ||
      inv.amount !== expectedAmount ||
      inv.dueDate !== expectedDue ||
      shouldBeReceived
    ) {
      changed = true;
      return {
        ...inv,
        clientName: expectedClient,
        description: expectedDesc,
        amount: expectedAmount,
        dueDate: expectedDue,
        ...(shouldBeReceived
          ? {
              status: "received" as const,
              receivedAt: inv.receivedAt || new Date().toISOString(),
            }
          : {}),
      };
    }
    return inv;
  });

  const existingProjectIds = new Set(
    updatedInvoices.map((i) => i.sourceProjectId).filter(Boolean)
  );
  const newInvoices: Invoice[] = [];

  for (const p of projects) {
    if (existingProjectIds.has(p.id) || (p.amount || 0) <= 0) continue;
    const isPaid = p.paymentStatus === "pago";
    newInvoices.push({
      id: `inv-proj-${p.id}`,
      sourceProjectId: p.id,
      kind: "income",
      clientName: p.clientName || "Cliente",
      description: `Projeto: ${p.title}`,
      category: "Projeto",
      amount: p.amount,
      dueDate: p.dueDate || todayStr,
      status: isPaid ? "received" : "pending",
      receivedAt: isPaid ? new Date().toISOString() : undefined,
    });
    addedCount += 1;
    changed = true;
  }

  const finalInvoices = [...newInvoices, ...updatedInvoices];

  if (changed) {
    try {
      localStorage.setItem(INVOICES_KEY, JSON.stringify(finalInvoices));
    } catch {}
  }

  return { invoices: finalInvoices, projects, addedCount };
}

export function loadMonthlyGoal(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(FINANCE_GOAL_KEY);
    if (!raw) return null;
    const parsed = parseInt(raw, 10);
    return !isNaN(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveMonthlyGoal(goal: number | null): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(FINANCE_GOAL_KEY, goal !== null ? String(goal) : "");
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "finance" } }));
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("sumios-data-sync");
      ch.postMessage({ scope: "finance", ts: Date.now() });
      ch.close();
    }
  } catch {}
}

export interface DashboardFinanceMetrics {
  monthlyGoal: number | null;
  receivedThisMonth: number;
  expensesThisMonth: number;
  netProfitThisMonth: number;
  toReceiveTotal: number;
  toReceiveCount: number;
  overdueCount: number;
  goalPercent: number;
  receivedCountThisMonth: number;
}

export function computeDashboardFinance(
  invoices: Invoice[],
  monthlyGoal: number | null
): DashboardFinanceMetrics {
  const todayStr = getLocalTodayStr();
  const currentMonthKey = getCurrentMonthKey();

  const getStatus = (inv: Invoice): "pending" | "received" | "overdue" => {
    if (inv.status === "received") return "received";
    if (inv.status === "overdue") return "overdue";
    if (inv.dueDate && inv.dueDate < todayStr) return "overdue";
    return "pending";
  };

  const getMonthKey = (inv: Invoice): string => {
    if (inv.status === "received" && inv.receivedAt) {
      return inv.receivedAt.length > 10
        ? formatYmInTz(inv.receivedAt)
        : inv.receivedAt.slice(0, 7);
    }
    return (inv.dueDate || "").slice(0, 7);
  };

  const incomes = invoices.filter((inv) => (inv.kind || "income") === "income");
  const expenses = invoices.filter((inv) => inv.kind === "expense");

  const receivedThisMonthList = incomes.filter(
    (inv) => getStatus(inv) === "received" && getMonthKey(inv) === currentMonthKey
  );
  const receivedThisMonth = receivedThisMonthList.reduce((acc, inv) => acc + inv.amount, 0);

  const expensesThisMonth = expenses
    .filter((inv) => getStatus(inv) === "received" && getMonthKey(inv) === currentMonthKey)
    .reduce((acc, inv) => acc + inv.amount, 0);

  const netProfitThisMonth = receivedThisMonth - expensesThisMonth;

  const openIncomes = incomes.filter((inv) => getStatus(inv) !== "received");
  const toReceiveTotal = openIncomes.reduce((acc, inv) => acc + inv.amount, 0);
  const overdueCount = openIncomes.filter((inv) => getStatus(inv) === "overdue").length;

  const goalPercent =
    monthlyGoal && monthlyGoal > 0
      ? Math.min(100, Math.round((receivedThisMonth / monthlyGoal) * 100))
      : 0;

  return {
    monthlyGoal,
    receivedThisMonth,
    expensesThisMonth,
    netProfitThisMonth,
    toReceiveTotal,
    toReceiveCount: openIncomes.length,
    overdueCount,
    goalPercent,
    receivedCountThisMonth: receivedThisMonthList.length,
  };
}

export interface StudioHealthSummary {
  score: number;
  mood: string;
  title: string;
  subtitle: string;
  activeCount: number;
  doneCount: number;
  totalCount: number;
  projectsLabel: string;
  moneyLabel: string;
  stepsLabel: string;
}

export function computeStudioHealth(
  projects: StudioProject[],
  finance: DashboardFinanceMetrics
): StudioHealthSummary {
  const todayStr = getLocalTodayStr();

  if (projects.length === 0) {
    return {
      score: 0,
      mood: "(•‿•)",
      title: "Vamos começar?",
      subtitle: "Seu estúdio ainda está vazio. Crie o primeiro projeto, que eu cuido dos prazos.",
      activeCount: 0,
      doneCount: 0,
      totalCount: 0,
      projectsLabel: "Nenhum ainda",
      moneyLabel: finance.toReceiveTotal > 0 ? `${formatShortBRL(finance.toReceiveTotal)} em aberto` : "Nada ainda",
      stepsLabel: "Nenhum ainda",
    };
  }

  const activeProjects = projects.filter((p) => p.columnId !== "finalizado");
  const doneProjects = projects.filter((p) => p.columnId === "finalizado");
  const overdueProjects = activeProjects.filter((p) => p.dueDate && p.dueDate < todayStr);

  const allDeliverables = projects.flatMap((p) => p.deliverables || []);
  const doneDeliverables = allDeliverables.filter((d) => d.done).length;
  const totalDeliverables = allDeliverables.length;

  const onTimeRate =
    activeProjects.length > 0
      ? (activeProjects.length - overdueProjects.length) / activeProjects.length
      : 1;
  const delivRate = totalDeliverables > 0 ? doneDeliverables / totalDeliverables : 0.5;
  const hasFinancialFlow =
    finance.receivedThisMonth > 0 || finance.toReceiveTotal > 0 || (finance.monthlyGoal || 0) > 0;

  const score = Math.min(
    100,
    Math.round(40 + onTimeRate * 30 + delivRate * 20 + (hasFinancialFlow ? 10 : 0))
  );

  let mood = "(•‿•)";
  let title = "Ritmo saudável";
  let subtitle = `${activeProjects.length} projeto(s) ativo(s) e ${doneDeliverables} etapa(s) concluída(s).`;

  if (overdueProjects.length > 0) {
    mood = "(•︵•)";
    title = "Atenção aos prazos";
    subtitle = `${overdueProjects.length} projeto(s) com prazo vencido precisam de revisão.`;
  } else if (score >= 80) {
    mood = "(★‿★)";
    title = "Estúdio voando!";
    subtitle = "Prazos em dia e entregas avançando no ritmo certo.";
  }

  const moneyLabel =
    finance.toReceiveTotal > 0
      ? `${formatShortBRL(finance.toReceiveTotal)} a receber`
      : finance.receivedThisMonth > 0
        ? `${formatShortBRL(finance.receivedThisMonth)} no mês`
        : "Nada em aberto";

  return {
    score,
    mood,
    title,
    subtitle,
    activeCount: activeProjects.length,
    doneCount: doneProjects.length,
    totalCount: projects.length,
    projectsLabel: `${activeProjects.length} ativo(s) · ${doneProjects.length} fim`,
    moneyLabel,
    stepsLabel:
      totalDeliverables > 0 ? `${doneDeliverables}/${totalDeliverables} feitas` : "Sem etapas",
  };
}
