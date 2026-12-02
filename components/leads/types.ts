export type LeadStatus = "novo" | "em_contato" | "qualificado" | "descartado";
export type LeadTemperature = "frio" | "morno" | "quente";
export type AttributionChannel =
  | "Orgânico"
  | "Tráfego Pago"
  | "Indicação"
  | "Outbound"
  | "WhatsApp"
  | "Instagram"
  | "Site"
  | "Outro";

export type CustomFieldType =
  | "text"
  | "number"
  | "currency"
  | "date"
  | "single_select"
  | "multi_select";

export interface CrmCompany {
  id: string;
  legalName: string; // Razão social
  tradeName: string; // Nome fantasia
  domain: string; // Site / Domínio
  cnpj: string;
  segment: string;
  size: string; // Porte (funcionários / faturamento)
  city: string;
  state: string;
  updatedAt: string;
}

export interface CrmCustomFieldDefinition {
  id: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
}

export interface CrmActivity {
  id: string;
  leadId: string;
  type: "call" | "whatsapp" | "email" | "meeting";
  title: string;
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:mm
  status: "pending" | "completed";
  completedAt?: string;
  createdAt: string;
}

export interface CrmTimelineEvent {
  id: string;
  leadId: string;
  type:
    | "note"
    | "email"
    | "message"
    | "call"
    | "status_change"
    | "owner_change"
    | "system";
  author: string;
  content: string;
  mentions?: string[];
  createdAt: string;
}

export interface CrmDeal {
  id: string;
  leadId: string;
  companyId?: string;
  title: string;
  amount: number;
  funnelName: string;
  stageName: string;
  status: "open" | "won" | "lost";
  expectedCloseDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  title: string;
  clientName: string;
  value: number; // Em Reais
  columnId: string;
  source: string;
  updatedAt: string;
  notes?: string;
  whatsappChatId?: string;
  phone?: string;

  // Passo 1: Identificação e Contato
  email?: string;
  phoneDdi?: string;
  roleTitle?: string;
  linkedinUrl?: string;

  // Passo 2: Empresa vinculada (entidade relacional)
  companyId?: string;
  companyName?: string;

  // Passo 3: Origem e Atribuição (preenchimento automático + somente leitura após entrada)
  attributionChannel?: AttributionChannel | string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  entryForm?: string;
  createdAt?: string;
  timezone?: string;

  // Passo 4: Qualificação Comercial
  ownerName?: string;
  leadStatus?: LeadStatus;
  temperature?: LeadTemperature;
  leadScore?: number;
  diagnosticPain?: string;
  diagnosticBudget?: string;
  diagnosticDeadline?: string;
  discardReason?: string;

  // Passo 5: Governança e LGPD
  optIn?: boolean;
  legalBasis?: string;
  consentAt?: string;
  doNotDisturb?: boolean;

  // Passo 6: Classificação e Campos Personalizados
  tags?: string[];
  customFields?: Record<string, string | number | string[]>;
}

export interface Column {
  id: string;
  title: string;
  subtitle: string;
  dotColor: string;
  order: number;
}
