export type WhatsAppConnectionStatus = "disconnected" | "connecting" | "connected";

export interface WhatsAppProfile {
  name: string;
  number: string;
  avatar?: string;
  connectedAt?: string;
}

export interface WhatsAppAttachment {
  type: "image" | "document" | "audio" | "video";
  name: string;
  url?: string;
  size?: string;
}

export interface WhatsAppReplyInfo {
  id?: string;
  text: string;
  senderName?: string;
}

export type WhatsAppDeletedScope = "everyone" | "local" | "unknown";

export interface WhatsAppMessage {
  id: string;
  chatId: string;
  sender: "me" | "client";
  text: string;
  timestamp: string;
  _ts?: number;
  status: "pending" | "sent" | "delivered" | "read" | "failed";
  errorText?: string;
  messageKind?: "whatsapp" | "internal_note" | "system";
  isInternalNote?: boolean;
  deleted?: boolean;
  deletedScope?: WhatsAppDeletedScope;
  deletedAt?: string;
  replyTo?: WhatsAppReplyInfo | null;
  attachment?: WhatsAppAttachment;
  mediaType?: "image" | "video" | "audio" | "audio_ptt" | "document" | "sticker" | string | null;
  fileName?: string | null;
  mediaUrl?: string | null;
  contactCard?: { name: string; phone: string; org?: string; avatar?: string }[];
  _rawMessage?: any;
}

export interface WhatsAppChat {
  id: string;
  name: string;
  number: string;
  avatar?: string;
  initials: string;
  color: "mint" | "lavender" | "ice" | "amber" | "coral";
  lastMessage: string;
  timestamp: string;
  _ts?: number;
  unreadCount: number;
  online: boolean;
  typing?: boolean;
  isGroup?: boolean;
  archived?: boolean;
  pinned?: boolean;
  muted?: boolean;
  muteEndTime?: number;
  isFavorite?: boolean;
  isBlocked?: boolean;
  lists?: string[];
  labels?: string[];
}

export interface WhatsAppLabel {
  id: string;
  name: string;
  color: string;
  predefinedId?: string;
}

export interface ChatMetaStore {
  favorites: string[];
  lists: Record<string, string[]>;
  blocked: string[];
}

export interface WhatsAppStatusResponse {
  status: WhatsAppConnectionStatus;
  profile?: WhatsAppProfile | null;
  unreadTotal: number;
}
