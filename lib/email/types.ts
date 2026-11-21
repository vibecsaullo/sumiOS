export type EmailFolder = "inbox" | "sent" | "archived" | "spam" | "trash";

export type EmailActionType =
  | "archive"
  | "unarchive"
  | "trash"
  | "deleteForever"
  | "spam"
  | "markRead"
  | "markUnread"
  | "toggleStar";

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
  url?: string;
  data?: string; // base64 para download/visualização
}

export interface EmailMessage {
  id: string;
  threadId?: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  body: string;
  bodyHtml?: string;
  date: string;
  isRead: boolean;
  isStarred?: boolean;
  bodyLoaded?: boolean;
  folder?: EmailFolder;
  provider: "google" | "microsoft";
  attachments?: EmailAttachment[];
}

export interface SendEmailRequest {
  to: string;
  subject: string;
  body: string;
  replyToId?: string;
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
