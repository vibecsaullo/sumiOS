export interface Invoice {
  id: string;
  clientName: string;
  description: string;
  amount: number; // Em Reais
  dueDate: string; // YYYY-MM-DD
  status: "pending" | "received" | "overdue";
  receivedAt?: string;
}

export interface MonthlyRevenue {
  month: string;
  year: number;
  label: string; // Ex: 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out'
  amount: number;
  isCurrent?: boolean;
}
