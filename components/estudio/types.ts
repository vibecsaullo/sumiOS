export type StudioColumnId = "iniciacao" | "desenvolvimento" | "aguardando" | "finalizado";

export type ProjectType = "design" | "dev" | "branding" | "other";

export type PaymentStatus = "pago" | "pendente" | "parcelado";

export interface ProjectDeliverable {
  id: string;
  text: string;
  done: boolean;
}

export interface StudioProject {
  id: string;
  sourceLeadId?: string;
  title: string;
  clientName: string;
  columnId: StudioColumnId;
  projectType: ProjectType;
  amount: number;
  paidAmount: number;
  paymentStatus: PaymentStatus;
  startDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  priorityTag?: "Urgente" | "Em dia" | "Atenção" | "";
  deliverables: ProjectDeliverable[];
  notes?: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface StudioColumnMeta {
  id: StudioColumnId;
  title: string;
  dotColor: string;
  subtitle: string;
}

export const STUDIO_COLUMNS: StudioColumnMeta[] = [
  {
    id: "iniciacao",
    title: "Iniciação",
    dotColor: "bg-[#6c63ff]",
    subtitle: "Briefing ou alinhamento inicial",
  },
  {
    id: "desenvolvimento",
    title: "Desenvolvimento",
    dotColor: "bg-[#0284c7]",
    subtitle: "Mão na massa e produção",
  },
  {
    id: "aguardando",
    title: "Aguardando cliente",
    dotColor: "bg-[#f59e0b]",
    subtitle: "Validação ou feedback do cliente",
  },
  {
    id: "finalizado",
    title: "Finalizado",
    dotColor: "bg-[#16a34a]",
    subtitle: "Entregue e concluído com sucesso",
  },
];

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  design: "Design UI/UX",
  dev: "Desenvolvimento",
  branding: "Branding",
  other: "Outro",
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  pago: { label: "Pago", badgeClass: "bg-[#d8f3e5] text-[#14532d]" },
  pendente: { label: "Pendente", badgeClass: "bg-[#ffdcd5] text-[#7f1d1d]" },
  parcelado: { label: "Parcelado", badgeClass: "bg-[#ffe9a8] text-[#78350f]" },
};

export interface ProjectTemplate {
  id: string;
  title: string;
  description: string;
  projectType: ProjectType;
  suggestedAmount: number;
  estimatedDays: number;
  badgeColor: string;
  deliverables: string[];
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "tpl-landing",
    title: "Landing Page Alta Conversão",
    description: "Estrutura estratégica, UI design no Figma e implementação responsiva.",
    projectType: "design",
    suggestedAmount: 4500,
    estimatedDays: 10,
    badgeColor: "bg-[#ece8fd] text-[#4c1d95]",
    deliverables: [
      "Briefing e referências visuais",
      "Copy e estrutura de seções (Wireframe)",
      "Layout UI Desktop + Mobile",
      "Implementação e animações",
      "Publicação e testes finais",
    ],
  },
  {
    id: "tpl-branding",
    title: "Identidade Visual Completa",
    description: "Conceito criativo, logotipo, paleta, tipografia e manual de marca.",
    projectType: "branding",
    suggestedAmount: 6000,
    estimatedDays: 14,
    badgeColor: "bg-[#ffe9a8] text-[#78350f]",
    deliverables: [
      "Pesquisa e posicionamento",
      "Moodboard e direções visuais",
      "Criação do logotipo e variações",
      "Paleta, tipografia e aplicações",
      "Entrega do Brandbook em PDF",
    ],
  },
  {
    id: "tpl-saas",
    title: "App / SaaS MVP",
    description: "Design System, fluxos principais e desenvolvimento full-stack.",
    projectType: "dev",
    suggestedAmount: 12000,
    estimatedDays: 25,
    badgeColor: "bg-[#cff0f8] text-[#0c4a6e]",
    deliverables: [
      "Arquitetura e modelagem de dados",
      "Protótipo navegável das telas core",
      "Desenvolvimento frontend e APIs",
      "Testes de fluxo e responsividade",
      "Deploy em produção e handover",
    ],
  },
  {
    id: "tpl-uikit",
    title: "Design System & UI Kit",
    description: "Tokens, componentes reutilizáveis e documentação para produto digital.",
    projectType: "design",
    suggestedAmount: 7200,
    estimatedDays: 15,
    badgeColor: "bg-[#d8f3e5] text-[#14532d]",
    deliverables: [
      "Auditoria de interface atual",
      "Definição de tokens (cores, fontes, espaçamento)",
      "Biblioteca de componentes base",
      "Estados, variantes e responsividade",
    ],
  },
];

export function getLocalDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatBRL(value: number): string {
  const safeVal = value || 0;
  const hasCents = Math.round(Math.abs(safeVal % 1) * 100) !== 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safeVal);
}
