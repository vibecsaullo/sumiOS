export type DocumentCategory =
  | "all"
  | "contracts_signed"
  | "drafts"
  | "receipts"
  | "assets";

export interface StoredDocument {
  id: string;
  name: string;
  category: "contracts_signed" | "drafts" | "receipts" | "assets";
  fileType: "pdf" | "docx" | "image" | "archive" | "other";
  size: string;
  uploadedAt: string;
  clientName: string;
  url?: string;
  previewUrl?: string;
}

export interface SOPStep {
  id: string;
  text: string;
  completed?: boolean;
}

export interface SOPItem {
  id: string;
  categoryId: string;
  title: string;
  estimatedTime: string; // Ex: '15 min', '30 min', '1h'
  updatedAt: string;
  areaTag: string; // Ex: 'Comercial', 'Operacional', 'Entrega', 'Financeiro'
  tagColor: "lavender" | "mint" | "ice" | "amber" | "coral";
  description: string;
  alertNote?: string;
  steps: SOPStep[];
  detailedContent?: string;
}

export interface SOPCategory {
  id: string;
  code: string; // Ex: '01', '02', '03', '04'
  title: string; // Ex: '01. Vendas & Propostas'
}
