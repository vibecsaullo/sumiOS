export type EmailFolder =
  | "inbox"
  | "unread"
  | "starred"
  | "snoozed"
  | "scheduled"
  | "awaiting_reply"
  | "sent"
  | "drafts"
  | "archived"
  | "spam"
  | "trash"
  | "all"
  | `label:${string}`;

export type EmailActionType =
  | "archive"
  | "unarchive"
  | "trash"
  | "restore"
  | "deleteForever"
  | "spam"
  | "notSpam"
  | "markRead"
  | "markUnread"
  | "toggleStar"
  | "pin"
  | "unpin"
  | "snooze"
  | "unsnooze"
  | "applyLabel"
  | "removeLabel"
  | "blockSender"
  | "unblockSender";

export interface EmailLabel {
  id: string;
  externalLabelId: string;
  name: string;
  color: string;
  type: "system" | "user";
}

export interface EmailTemplate {
  id: string;
  title: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  category: string;
  variables?: string[];
}

export interface EmailSignature {
  id: string;
  emailAccountId: string;
  name: string;
  htmlContent: string;
  autoInsertNew: boolean;
  autoInsertReply: boolean;
  isDefault: boolean;
}

export interface BlockedSender {
  id: string;
  pattern: string;
  matchType: "email" | "domain";
  createdAt: string;
}

export interface TokenData {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Timestamp de expiração em milissegundos
}

export interface ConnectedAccount {
  id: string; // email address ou ID único
  email: string;
  provider: "google" | "microsoft";
  name?: string;
  avatar?: string;
  tokens: TokenData;
  active: boolean;
  createdAt?: string;
}

export interface UserEmailConnection {
  id: string;
  userId: string; // ID do usuário logado no SaaS
  provider: "google" | "microsoft";
  emailAddress: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  createdAt: string;
}

export interface EmailAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: string; // Ex: "1.2 MB" ou "450 KB"
  sizeBytes?: number;
  url?: string;
  data?: string; // base64 para download/visualização
}

export interface EmailMessage {
  id: string;
  threadId?: string;
  rfcMessageId?: string;
  inReplyTo?: string;
  referencesHeader?: string;
  listUnsubscribeUrl?: string;
  messageKind?: "email" | "internal_note" | "system";
  from: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  snippet: string;
  body: string;
  bodyHtml?: string;
  date: string;
  sentAtIso?: string;
  isRead: boolean;
  isStarred?: boolean;
  isPinned?: boolean;
  isDraft?: boolean;
  snoozedUntil?: string | null;
  scheduledAt?: string | null;
  followUpIfNoReplyAt?: string | null;
  labels?: string[];
  bodyLoaded?: boolean;
  folder?: EmailFolder;
  provider: "google" | "microsoft";
  attachments?: EmailAttachment[];
  leadId?: string | null;
  contactId?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  openCount?: number;
  clickCount?: number;
}

export interface SendEmailRequest {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  replyToId?: string;
  threadId?: string;
  inReplyTo?: string;
  referencesHeader?: string;
  scheduledAt?: string;
  followUpIfNoReplyAt?: string;
  trackingEnabled?: boolean;
  attachments?: {
    filename: string;
    mimeType: string;
    content: string; // base64
  }[];
}

export interface ConnectedAccountSummary {
  id: string;
  email: string;
  provider: "google" | "microsoft";
  name?: string;
  avatar?: string;
  active: boolean;
}

export interface EmailStatusResponse {
  connected: boolean;
  email?: string;
  provider?: "google" | "microsoft";
  name?: string;
  avatar?: string;
  isMock?: boolean;
  accounts?: ConnectedAccountSummary[];
}
