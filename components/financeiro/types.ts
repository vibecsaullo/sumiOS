export type InvoiceKind = "income" | "expense";

export interface Invoice {
  id: string;
  clientName: string;
  description: string;
  amount: number; // Em Reais
  dueDate: string; // YYYY-MM-DD
  status: "pending" | "received" | "overdue";
  receivedAt?: string;
  kind?: InvoiceKind; // default 'income'
  category?: string;
  sourceProjectId?: string;
}

export interface MonthlyRevenue {
  month: string; // YYYY-MM
  year: number;
  label: string; // Ex: 'Jul', 'Ago', ...
  amount: number;
  expenseAmount?: number;
  isCurrent?: boolean;
}

export const INCOME_CATEGORIES = [
  "Projeto",
  "Mensalidade / Recorrente",
  "Consultoria",
  "Outro",
];

export const EXPENSE_CATEGORIES = [
  "Software / Ferramentas",
  "Impostos",
  "Terceiros / Freelas",
  "Marketing / Ads",
  "Infraestrutura",
  "Outro",
];

export function formatFinanceBRL(val: number): string {
  const safeVal = val || 0;
  const hasCents = Math.round(Math.abs(safeVal % 1) * 100) !== 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safeVal);
}
