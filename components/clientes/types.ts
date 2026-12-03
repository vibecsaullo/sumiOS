export type ClientStatus =
  | "ativo"
  | "negociacao"
  | "pausado"
  | "inativo"
  | "arquivado"
  | "bloqueado";

export interface ClientItem {
  id: string;
  name: string; // Empresa ou nome do cliente
  crmName?: string; // Nome editado manualmente no CRM (prioridade absoluta)
  contact: string; // Contato principal
  email: string;
  phone: string;
  document?: string; // CNPJ ou CPF
  phoneCanonical?: string | null;
  emailCanonical?: string | null;
  documentCanonical?: string | null;
  originChannel?: string;
  ownerId?: string | null;
  ownerName?: string;
  tags?: string[];
  isArchived?: boolean;
  isBlocked?: boolean;
  lastInteractionAt?: string | null;
  deletedAt?: string | null;
  segment: string;
  status: ClientStatus;
  manualBilled?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export const CLIENT_STATUS_META: Record<
  ClientStatus,
  { label: string; badgeClass: string }
> = {
  ativo: { label: "Ativo", badgeClass: "bg-[#d8f3e5] text-[#14532d]" },
  negociacao: { label: "Em negociação", badgeClass: "bg-[#ece8fd] text-[#4c1d95]" },
  pausado: { label: "Pausado", badgeClass: "bg-[#ffe9a8] text-[#78350f]" },
  inativo: { label: "Inativo", badgeClass: "bg-[#f4f5f9] text-[#64748b]" },
  arquivado: { label: "Arquivado", badgeClass: "bg-[#f1f5f9] text-[#475569]" },
  bloqueado: { label: "Bloqueado", badgeClass: "bg-[#ffdcd5] text-[#991b1b]" },
};

export const CLIENT_SEGMENTS = [
  "Agência / Estúdio",
  "Tecnologia / SaaS",
  "E-commerce",
  "Saúde & Bem-estar",
  "Educação",
  "Serviços Locais",
  "Outro",
];

export function formatClientBRL(value: number): string {
  const safeVal = value || 0;
  const hasCents = Math.round(Math.abs(safeVal % 1) * 100) !== 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safeVal);
}
