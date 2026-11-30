import type { WhatsAppConnectionStatus, WhatsAppLabel, WhatsAppMessage, WhatsAppProfile } from "./types";

export interface ProviderSendInput {
  to: string;
  text?: string;
  attachmentBase64?: string;
  attachmentName?: string;
  mimeType?: string;
  quotedMessageId?: string;
}

export interface ProviderActionResult {
  ok: boolean;
  externalId?: string;
  error?: string;
  raw?: unknown;
}

export interface WhatsAppProviderAdapter {
  readonly providerName: "evolution" | "waha" | "cloud_api";
  startConnection(instanceName: string): Promise<{ status: WhatsAppConnectionStatus; qr: string | null }>;
  disconnect(instanceName: string): Promise<void>;
  getStatus(instanceName: string): Promise<{
    status: WhatsAppConnectionStatus;
    qr: string | null;
    profile: WhatsAppProfile | null;
  }>;
  sendMessage(instanceName: string, input: ProviderSendInput): Promise<{ message: WhatsAppMessage; chatId: string }>;
  archiveChat(instanceName: string, chatId: string, archive: boolean): Promise<ProviderActionResult>;
  deleteChat(instanceName: string, chatId: string): Promise<ProviderActionResult>;
  clearChat(instanceName: string, chatId: string): Promise<ProviderActionResult>;
  deleteMessageForEveryone(
    instanceName: string,
    chatId: string,
    messageId: string,
    fromMe: boolean
  ): Promise<ProviderActionResult>;
  blockContact(instanceName: string, chatId: string, block: boolean): Promise<ProviderActionResult>;
  createLabel(instanceName: string, name: string, color: string): Promise<{ ok: boolean; label?: WhatsAppLabel; error?: string }>;
  deleteLabel(instanceName: string, labelId: string): Promise<ProviderActionResult>;
  assignLabel(
    instanceName: string,
    chatId: string,
    labelId: string,
    action: "add" | "remove"
  ): Promise<ProviderActionResult>;
}
