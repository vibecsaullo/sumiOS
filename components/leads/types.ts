export interface Lead {
  id: string;
  title: string;
  clientName: string;
  value: number; // Em Reais
  columnId: string;
  source: string; // ex: 'WhatsApp', 'Instagram', 'Indicação', 'LinkedIn', 'Site', 'Outro'
  updatedAt: string;
  notes?: string;
  whatsappChatId?: string;
  phone?: string;
}

export interface Column {
  id: string;
  title: string;
  subtitle: string;
  dotColor: string; // hex ou classe (ex: #7c5cfc, #0284c7, #ffd236, #16a34a)
  order: number;
}
