"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { getDocumentBlob } from "@/lib/document-storage";
import {
  MessageCircle,
  MessageSquare,
  Inbox,
  FolderKanban,
  PanelRight,
  Search,
  RefreshCw,
  LogOut,
  Send,
  Paperclip,
  Check,
  CheckCheck,
  Clock,
  ShieldCheck,
  Phone,
  Video,
  Image as ImageIcon,
  Music,
  Mic,
  Play,
  Pause,
  SquarePen,
  X,
  FileText,
  Loader2,
  Download,
  Users,
  Plus,
  UserPlus,
  MoreVertical,
  Archive,
  ArchiveRestore,
  Star,
  BellOff,
  Bell,
  Trash2,
  Eraser,
  Ban,
  FolderPlus,
  MailOpen,
  Mail,
  Pin,
  ChevronRight,
  Copy,
  Smile,
  ChevronDown,
  Reply,
  History,
  ArrowLeft,
  Infinity as InfinityIcon,
  CheckSquare,
  Tag,
  Briefcase,
  BadgeCheck,
  Edit2,
  Lock,
  RotateCcw,
  Calendar,
  UserCheck,
  Link2,
} from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import {
  WhatsAppChat,
  WhatsAppMessage,
  WhatsAppProfile,
  WhatsAppConnectionStatus,
  WhatsAppLabel,
} from "@/lib/whatsapp/types";
import dynamic from "next/dynamic";
import type { Lead, Column } from "@/components/leads/types";

const LeadModal = dynamic(
  () => import("@/components/leads/lead-modal").then((m) => m.LeadModal),
  { ssr: false }
);
const ConfirmModal = dynamic(
  () => import("@/components/ui/confirm-modal").then((m) => m.ConfirmModal),
  { ssr: false }
);

const DEFAULT_LEADS_COLUMNS: Column[] = [
  { id: "chegou", title: "Chegou", subtitle: "Alguém te procurou", dotColor: "#6c63ff", order: 0 },
  { id: "conversando", title: "Conversando", subtitle: "Você já respondeu", dotColor: "#06b6d4", order: 1 },
  { id: "proposta", title: "Proposta enviada", subtitle: "A bola está com ela", dotColor: "#f59e0b", order: 2 },
  { id: "reuniao", title: "Reunião", subtitle: "Marcada ou acontecida", dotColor: "#ff6b3d", order: 3 },
  { id: "fechou", title: "Fechou", subtitle: "Virou trabalho", dotColor: "#16a34a", order: 4 },
];

const PASTEL_COLORS = ["mint", "lavender", "ice", "amber", "coral"] as const;

type ChatFilterTab =
  | "all"
  | "unread"
  | "favorites"
  | "archived"
  | `list:${string}`
  | `label:${string}`
  | `stage:${string}`;

function formatWhatsAppDateLabel(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return "";
  const ms = ts > 1e12 ? ts : ts * 1000;
  const msgDate = new Date(ms);
  if (isNaN(msgDate.getTime())) return "";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMsg = new Date(msgDate.getFullYear(), msgDate.getMonth(), msgDate.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfMsg.getTime()) / 86400000);

  if (diffDays === 0) return "Hoje";
  if (diffDays === 1) return "Ontem";
  if (diffDays > 1 && diffDays < 7) {
    const weekday = msgDate.toLocaleDateString("pt-BR", { weekday: "long" });
    return weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }
  if (msgDate.getFullYear() === now.getFullYear()) {
    return msgDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  }
  return msgDate.toLocaleDateString("pt-BR");
}

function normalizeLeadValue(raw: any): number {
  if (typeof raw?.value === "number" && Number.isFinite(raw.value) && raw.value > 0) {
    return raw.value;
  }
  if (typeof raw?.value === "string" && raw.value.trim() !== "") {
    const parsed = Number(raw.value.replace(/[^\d.,-]/g, "").replace(",", "."));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof raw?.amount_cents === "number" && Number.isFinite(raw.amount_cents) && raw.amount_cents > 0) {
    return raw.amount_cents / 100;
  }
  if (typeof raw?.amount === "number" && Number.isFinite(raw.amount) && raw.amount > 0) {
    return raw.amount;
  }
  return Number(raw?.value) || 0;
}

function normalizeLeadRecord(raw: any): Lead {
  return {
    ...raw,
    value: normalizeLeadValue(raw),
  };
}

function findLeadForChat(
  chat: { id: string; number?: string; name?: string },
  leads: Lead[]
): Lead | null {
  const byJid = leads.find((l) => l.whatsappChatId === chat.id);
  if (byJid) return byJid;
  const cleanNum = (chat.number || chat.id.split("@")[0]).replace(/\D/g, "");
  return (
    leads.find(
      (l) =>
        (cleanNum.length >= 8 &&
          l.phone &&
          l.phone.replace(/\D/g, "").slice(-8) === cleanNum.slice(-8)) ||
        (chat.name && l.clientName.toLowerCase() === chat.name.toLowerCase())
    ) || null
  );
}

interface WhatsAppContactItem {
  id: string;
  name: string;
  number: string;
  avatar: string | null;
  isGroup: boolean;
}

interface AttachmentDraft {
  name: string;
  type: "image" | "document" | "audio" | "video";
  size: string;
  base64: string;
  mimeType: string;
}

const WAVEFORM_BARS = [
  32, 65, 45, 88, 52, 74, 38, 95, 62, 42, 78, 84, 48, 92, 58, 36, 72, 64, 40, 82, 54, 68, 44, 50,
];

function getAvatarBadgeColor(color: WhatsAppChat["color"]) {
  switch (color) {
    case "mint":
      return "bg-[#d8f3e5] text-[#14532d]";
    case "lavender":
      return "bg-[#ece8fd] text-[#4c1d95]";
    case "ice":
      return "bg-[#cff0f8] text-[#0c4a6e]";
    case "amber":
      return "bg-[#ffe9a8] text-[#78350f]";
    case "coral":
      return "bg-[#ffdcd5] text-[#7f1d1d]";
    default:
      return "bg-[#ece8fd] text-[#4c1d95]";
  }
}

function getPinnedCardGradient(color: WhatsAppChat["color"]) {
  switch (color) {
    case "mint":
      return "from-[#c7f2d8] via-[#a7e8c3] to-[#14532d]";
    case "lavender":
      return "from-[#e2dcfe] via-[#c7bdfa] to-[#3b1c71]";
    case "ice":
      return "from-[#c2ebf7] via-[#9bdcf2] to-[#0c4a6e]";
    case "amber":
      return "from-[#fde396] via-[#f7ce65] to-[#78350f]";
    case "coral":
      return "from-[#ffd0c7] via-[#f7afa0] to-[#7f1d1d]";
    default:
      return "from-[#e2dcfe] via-[#c7bdfa] to-[#3b1c71]";
  }
}

// Helper to match phone numbers ignoring optional Brazilian 9th digit
function matchesPhoneSearch(chatNum: string, queryDigits: string): boolean {
  if (!queryDigits) return false;
  const cleanChat = chatNum.replace(/\D/g, "");
  if (cleanChat.includes(queryDigits)) return true;
  if (queryDigits.length >= 8 && cleanChat.length >= 8) {
    const last8Query = queryDigits.slice(-8);
    const last8Chat = cleanChat.slice(-8);
    if (last8Query === last8Chat) return true;
  }
  return false;
}

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

// ─── 0. Styled Waveform Audio Player (Dribbble Light Reference Style) ────────
interface WaveformAudioPlayerProps {
  src: string;
  isMe: boolean;
  isPtt?: boolean;
}

const WaveformAudioPlayer = React.memo(function WaveformAudioPlayer({
  src,
  isMe,
}: WaveformAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const playerIdRef = useRef<string>(`wpp-aud-${Math.random().toString(36).slice(2, 9)}`);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const detailId = (e as CustomEvent<string>).detail;
      if (detailId !== playerIdRef.current && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener("sumios:audio-play", onOtherPlay);
    return () => window.removeEventListener("sumios:audio-play", onOtherPlay);
  }, []);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      window.dispatchEvent(new CustomEvent("sumios:audio-play", { detail: playerIdRef.current }));
      el.playbackRate = playbackRate;
      el.play().catch(() => {});
    }
  };

  const cycleRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextRate: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) audioRef.current.playbackRate = nextRate;
  };

  return (
    <div
      className={`flex items-center gap-3 py-1.5 px-2.5 rounded-2xl min-w-[220px] sm:min-w-[250px] ${
        isMe ? "bg-white/15" : "bg-[#f1effe]"
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = (e.target as HTMLAudioElement).duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.target as HTMLAudioElement;
          setCurrentTime(el.currentTime);
          if (el.duration && Number.isFinite(el.duration)) {
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer shadow-sm ${
          isMe
            ? "bg-white text-[#6c63ff]"
            : "bg-[#6c63ff] text-white hover:bg-[#5a52e0]"
        }`}
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      <div
        className="flex-1 flex items-center gap-[3px] h-7 cursor-pointer"
        onClick={(e) => {
          const el = audioRef.current;
          if (!el || !el.duration) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          el.currentTime = ratio * el.duration;
        }}
      >
        {WAVEFORM_BARS.map((heightPct, idx) => {
          const barPct = (idx / WAVEFORM_BARS.length) * 100;
          const isPlayed = barPct <= progress;
          return (
            <span
              key={idx}
              style={{ height: `${heightPct}%` }}
              className={`flex-1 rounded-full transition-colors ${
                isMe
                  ? isPlayed
                    ? "bg-white"
                    : "bg-white/35"
                  : isPlayed
                  ? "bg-[#6c63ff]"
                  : "bg-[#6c63ff]/30"
              }`}
            />
          );
        })}
      </div>

      <span
        className={`text-[11px] font-bold tabular-nums shrink-0 ${
          isMe ? "text-white/90" : "text-[#64748b]"
        }`}
      >
        {playing || currentTime > 0
          ? formatAudioSeconds(currentTime)
          : duration > 0
          ? formatAudioSeconds(duration)
          : "0:15"}
      </span>

      <button
        type="button"
        onClick={cycleRate}
        title="Velocidade de reprodução"
        className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold tabular-nums cursor-pointer transition-colors ${
          isMe
            ? "bg-white/20 hover:bg-white/30 text-white"
            : "bg-[#6c63ff]/10 hover:bg-[#6c63ff]/20 text-[#6c63ff]"
        }`}
      >
        {playbackRate}x
      </button>
    </div>
  );
});

// ─── 1. Memoized Chat List Item (Dribbble Light Mode) ────────────────────────
interface ChatListItemProps {
  chat: WhatsAppChat;
  isActive: boolean;
  isMenuOpen: boolean;
  presence?: string;
  allLabels?: WhatsAppLabel[];
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (chatId: string) => void;
  onSelect: (chatId: string) => void;
  onOpenMenu: (chatId: string, e?: React.MouseEvent) => void;
  onAvatarError?: (chatId: string, failedUrl: string) => void;
  renderMenu: (chat: WhatsAppChat, posClass: string) => React.ReactNode;
}

const ChatListItem = React.memo(function ChatListItem({
  chat,
  isActive,
  isMenuOpen,
  presence,
  allLabels = [],
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onSelect,
  onOpenMenu,
  onAvatarError,
  renderMenu,
}: ChatListItemProps) {
  const [imgFailedUrl, setImgFailedUrl] = useState<string | null>(null);
  const isComposing = presence === "composing";
  const isRecording = presence === "recording";
  const isOnline =
    !chat.isGroup &&
    (Boolean(chat.online) || presence === "available" || isComposing || isRecording);

  return (
    <div
      onClick={() => {
        if (selectionMode && onToggleSelect) {
          onToggleSelect(chat.id);
        } else {
          onSelect(chat.id);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenMenu(chat.id);
      }}
      className={`group relative w-full flex items-center gap-3 p-2.5 rounded-[18px] transition-colors cursor-pointer select-none ${
        isSelected
          ? "bg-[#e9e3ff] ring-1 ring-[#635bff]/45 shadow-sm"
          : isActive
          ? "bg-[#ede9fe] ring-1 ring-[#635bff]/25 shadow-sm"
          : "bg-white hover:bg-[#f8f9fc]"
      }`}
    >
      {onToggleSelect && selectionMode && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(chat.id);
          }}
          title={isSelected ? "Desmarcar" : "Selecionar"}
          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            isSelected
              ? "bg-[#6c63ff] border-[#6c63ff] text-white"
              : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
          }`}
        >
          <Check className="w-3 h-3" strokeWidth={2.5} />
        </button>
      )}
      {/* Avatar rounded-[14px] */}
      <div className="relative shrink-0">
        {chat.avatar && imgFailedUrl !== chat.avatar ? (
          <img
            src={chat.avatar}
            alt={chat.name}
            loading="lazy"
            decoding="async"
            className="w-11 h-11 rounded-[14px] object-cover shadow-sm"
            onError={() => {
              const failed = chat.avatar || "";
              setImgFailedUrl(failed);
              if (failed && onAvatarError) onAvatarError(chat.id, failed);
            }}
          />
        ) : (
          <div
            className={`w-11 h-11 rounded-[14px] flex items-center justify-center font-bold text-xs ${
              isActive
                ? "bg-[#1e1f26] text-white"
                : getAvatarBadgeColor(chat.color)
            } shadow-sm`}
          >
            {chat.isGroup ? <Users className="w-5 h-5" /> : chat.initials}
          </div>
        )}
        {!chat.isGroup && isOnline && (
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#16a34a] ring-2 ring-white" />
        )}
      </div>

      {/* Info & Last Message */}
      <div className="flex-1 min-w-0 text-left">
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <h4 className="text-[13.5px] font-bold text-[#18181b] truncate">
              {chat.name}
            </h4>
            {chat.isFavorite && (
              <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
            )}
            {chat.muted && <BellOff className="w-3 h-3 text-[#94a3b8] shrink-0" />}
            {chat.isBlocked && <Ban className="w-3 h-3 text-red-500 shrink-0" />}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {chat.unreadCount === 0 && (
              <CheckCheck className="w-3.5 h-3.5 text-[#4338ca] shrink-0" strokeWidth={2.4} />
            )}
            <span className="text-[11px] text-[#94a3b8] font-medium">
              {chat.timestamp}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          {isComposing ? (
            <p className="text-xs text-[#16a34a] font-semibold truncate leading-tight">
              digitando...
            </p>
          ) : isRecording ? (
            <p className="text-xs text-[#16a34a] font-semibold truncate leading-tight flex items-center gap-1">
              <Mic className="w-3 h-3 shrink-0" />
              <span>Gravando áudio...</span>
            </p>
          ) : (
            <p className="text-xs text-[#64748b] truncate leading-tight">
              {chat.lastMessage || "Conversa iniciada"}
            </p>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {chat.lists && chat.lists.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#ece8fd] text-[#4c1d95] max-w-[70px] truncate">
                {chat.lists[0]}
              </span>
            )}
            {chat.unreadCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-extrabold bg-[#ff4d2e] text-white flex items-center justify-center shadow-sm">
                {chat.unreadCount}
              </span>
            )}
            {chat.pinned && (
              <Pin className="w-3.5 h-3.5 text-[#6c63ff] rotate-45 shrink-0 fill-[#6c63ff]/20" />
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenMenu(chat.id, e);
              }}
              title="Opções da conversa"
              className="w-6 h-6 rounded-full hover:bg-black/5 text-[#64748b] hover:text-[#18181b] flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {(chat.labels || []).length > 0 && (
          <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
            {(chat.labels || []).map((lid) => {
              const lbl = allLabels.find((l) => l.id === lid);
              if (!lbl) return null;
              return (
                <span
                  key={lid}
                  className="inline-flex items-center px-2 py-0.5 rounded-[7px] text-[10px] font-bold text-[#0f172a] max-w-[125px] truncate shadow-2xs"
                  style={{
                    backgroundColor: lbl.color,
                  }}
                >
                  <span className="truncate">{lbl.name}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {isMenuOpen && renderMenu(chat, "right-3 top-12")}
    </div>
  );
});

// ─── 2. Memoized Message Bubble (Dribbble Light Mode + Lavender Sent) ────────
interface MessageBubbleProps {
  msg: WhatsAppMessage;
  activeChatName: string;
  activeChatAvatar?: string;
  activeChatInitials?: string;
  activeChatColor?: WhatsAppChat["color"];
  localMediaData?: string;
  isHighlighted?: boolean;
  onReply: (msg: WhatsAppMessage) => void;
  onJumpToMessage: (msgId?: string) => void;
  onDeleteMessage?: (msg: WhatsAppMessage, mode?: "everyone" | "local") => void;
  onRetryMessage?: (msg: WhatsAppMessage) => void;
  onStartContactChat?: (phone: string, name: string) => void;
}

const expandedMessageIdsCache = new Set<string>();

function truncateWhatsAppMessage(
  text: string,
  maxLines = 6,
  maxChars = 340
): { isLong: boolean; preview: string } {
  if (!text) return { isLong: false, preview: "" };

  const lines = text.split("\n");
  const codePoints = Array.from(text);

  if (lines.length <= maxLines && codePoints.length <= maxChars) {
    return { isLong: false, preview: text };
  }

  let candidate = lines.slice(0, maxLines).join("\n");
  const candidatePoints = Array.from(candidate);

  if (candidatePoints.length > maxChars) {
    let cutIdx = maxChars;
    // Recuar até o último espaço/quebra de linha para não cortar palavras pela metade
    for (let i = maxChars; i > Math.floor(maxChars * 0.6); i--) {
      if (/\s/.test(candidatePoints[i - 1])) {
        cutIdx = i - 1;
        break;
      }
    }
    candidate = candidatePoints.slice(0, cutIdx).join("");
  }

  const trimmed = candidate.replace(/\s+$/, "");
  if (trimmed.length >= text.trimEnd().length) {
    return { isLong: false, preview: text };
  }

  return { isLong: true, preview: trimmed };
}

const MessageBubble = React.memo(function MessageBubble({
  msg,
  activeChatName,
  activeChatAvatar,
  activeChatInitials,
  activeChatColor = "lavender",
  localMediaData,
  isHighlighted,
  onReply,
  onJumpToMessage,
  onDeleteMessage,
  onRetryMessage,
  onStartContactChat,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [expandedContactIdx, setExpandedContactIdx] = useState<number | null>(null);
  const [myReaction, setMyReaction] = useState<string | null>(null);
  const [isTextExpanded, setIsTextExpanded] = useState<boolean>(() =>
    expandedMessageIdsCache.has(msg.id)
  );
  const isMe = msg.sender === "me";
  const isInternalNote = msg.messageKind === "internal_note" || msg.isInternalNote === true;
  const textTruncInfo = useMemo(
    () => truncateWhatsAppMessage(msg.text || ""),
    [msg.text]
  );

  useEffect(() => {
    setIsTextExpanded(expandedMessageIdsCache.has(msg.id));
  }, [msg.id]);

  const handleReact = async (emoji: string) => {
    const next = myReaction === emoji ? "" : emoji;
    setMyReaction(next || null);
    try {
      await fetch("/api/whatsapp/message-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: msg.chatId,
          messageId: msg.id,
          action: "react",
          payload: { emoji: next, fromMe: isMe },
        }),
      });
    } catch {}
  };

  const handleCopy = () => {
    if (!msg.text) return;
    navigator.clipboard?.writeText(msg.text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  };
  const mediaUrl =
    localMediaData ||
    (msg.id && !msg.id.startsWith("temp-")
      ? `/api/whatsapp/media?id=${encodeURIComponent(msg.id)}`
      : "");

  const quotedSender = msg.replyTo
    ? msg.replyTo.senderName || activeChatName || "Contato"
    : "";

  if (msg.messageKind === "system") {
    return (
      <div id={`msg-${msg.id}`} className="flex justify-center my-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f1f5f9] border border-[#e2e8f0] text-[#475569] text-[11px] font-semibold">
          <span>{msg.text}</span>
          <span className="text-[#94a3b8] text-[10px]">· {msg.timestamp}</span>
        </span>
      </div>
    );
  }

  return (
    <div
      id={`msg-${msg.id}`}
      className={`group flex items-end gap-2.5 ${
        isMe ? "justify-end" : "justify-start"
      } transition-all duration-300 ${isHighlighted ? "scale-[1.01]" : ""}`}
    >
      {/* Avatar pequeno ao lado do balão recebido */}
      {!isMe && (
        <div className="shrink-0 mb-0.5">
          {activeChatAvatar ? (
            <img
              src={activeChatAvatar}
              alt={activeChatName}
              loading="lazy"
              decoding="async"
              className="w-8 h-8 rounded-[12px] object-cover shadow-sm"
            />
          ) : (
            <div
              className={`w-8 h-8 rounded-[12px] flex items-center justify-center font-bold text-[10.5px] ${getAvatarBadgeColor(
                activeChatColor
              )} shadow-sm`}
            >
              {activeChatInitials || activeChatName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      )}

      <div className="relative flex items-center gap-1.5 max-w-[82%] sm:max-w-[72%]">
        {/* Botões de ação (aparecem à esquerda nas minhas mensagens) */}
        {isMe && !msg.deleted && (
          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity shrink-0">
            {onDeleteMessage && !msg.id.startsWith("temp-") && (
              <>
                <button
                  type="button"
                  onClick={() => onDeleteMessage(msg, "everyone")}
                  title="Apagar para todos"
                  className="w-7 h-7 rounded-full bg-white border border-[#eef0f6] hover:bg-red-50 text-[#64748b] hover:text-red-500 flex items-center justify-center cursor-pointer shadow-sm"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {msg.text && (
              <button
                type="button"
                onClick={handleCopy}
                title="Copiar texto"
                className="w-7 h-7 rounded-full bg-white border border-[#eef0f6] hover:bg-[#f1effe] text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center cursor-pointer shadow-sm"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#16a34a]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => onReply(msg)}
              title="Responder mensagem"
              className="w-7 h-7 rounded-full bg-white border border-[#eef0f6] hover:bg-[#f1effe] text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center cursor-pointer shadow-sm"
            >
              <Reply className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          className={`px-4 py-3 transition-all duration-300 ${
            isHighlighted
              ? "ring-2 ring-[#635bff] bg-[#ede9fe] text-[#18181b] rounded-[20px] shadow-md"
              : isInternalNote
              ? "bg-[#fef9c3] border border-[#fde047] text-[#713f12] rounded-[20px] rounded-tr-md shadow-sm"
              : isMe
              ? "bg-[#635bff] text-white rounded-[20px] rounded-tr-md shadow-[0_6px_18px_-4px_rgba(99,91,255,0.45)]"
              : "bg-white border border-[#eef0f6] text-[#1e293b] rounded-[20px] rounded-tl-md shadow-sm"
          }`}
        >
          {isInternalNote && (
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#a16207] mb-1">
              <Lock className="w-3 h-3" />
              <span>Nota interna · Equipe</span>
            </div>
          )}
          {/* Nome do remetente no topo do balão recebido (estilo Dribbble) */}
          {!isMe && !isInternalNote && (
            <p className="text-[11.5px] font-bold text-[#18181b] mb-1">
              {activeChatName}
            </p>
          )}

          {msg.deleted ? (
            <div
              className={`flex items-center gap-1.5 text-xs sm:text-[13px] italic py-0.5 select-none ${
                isMe ? "text-white/85" : "text-[#64748b]"
              }`}
            >
              <Ban className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>
                {msg.deletedScope === "everyone"
                  ? isMe
                    ? "Você apagou esta mensagem"
                    : "Esta mensagem foi apagada"
                  : msg.deletedScope === "local"
                  ? "Mensagem removida deste dispositivo"
                  : "Mensagem excluída"}
              </span>
            </div>
          ) : (
            <>
          {/* Bloco de Citação de Reply dentro do balão */}
          {msg.replyTo && (
            <div
              onClick={() => onJumpToMessage(msg.replyTo?.id)}
              title={msg.replyTo.id ? "Ir para a mensagem original" : undefined}
              className={`rounded-xl px-3 py-2 mb-2 text-xs cursor-pointer transition-colors select-none ${
                isMe
                  ? "bg-black/15 hover:bg-black/25 border-l-4 border-white text-white"
                  : "bg-[#f1effe] hover:bg-[#e5e0] border-l-4 border-[#6c63ff] text-[#1e1b4b]"
              }`}
            >
              <p
                className={`font-bold text-[11.5px] leading-snug mb-0.5 ${
                  isMe ? "text-white" : "text-[#6c63ff]"
                }`}
              >
                {quotedSender}
              </p>
              <p
                className={`text-[12px] line-clamp-3 leading-snug ${
                  isMe ? "text-white/90" : "text-[#475569]"
                }`}
              >
                {msg.replyTo.text}
              </p>
            </div>
          )}

          {/* 1. Mídia: Imagem */}
          {msg.mediaType === "image" && mediaUrl && (
            <div className="mb-2 w-[250px] sm:w-[290px] h-[200px] rounded-[18px] overflow-hidden bg-black/5 border border-black/5">
              <img
                src={mediaUrl}
                alt={msg.text || "Imagem WhatsApp"}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover cursor-pointer hover:opacity-95 transition-opacity"
                onClick={() => window.open(mediaUrl, "_blank")}
              />
            </div>
          )}

          {/* 2. Mídia: Áudio ou Mensagem de voz com Waveform */}
          {(msg.mediaType === "audio" || msg.mediaType === "audio_ptt") && mediaUrl && (
            <div className="mb-1">
              <WaveformAudioPlayer
                src={mediaUrl}
                isMe={isMe}
                isPtt={msg.mediaType === "audio_ptt"}
              />
            </div>
          )}

          {/* 3. Mídia: Vídeo */}
          {msg.mediaType === "video" && mediaUrl && (
            <div className="mb-2 w-[250px] sm:w-[290px] h-[200px] rounded-[18px] overflow-hidden bg-black/10 border border-black/5">
              <video
                controls
                preload="metadata"
                src={mediaUrl}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {/* 4. Mídia: Documento */}
          {msg.mediaType === "document" && mediaUrl && (
            <div className="mb-2">
              <a
                href={mediaUrl}
                download={msg.fileName || "arquivo"}
                className={`p-2.5 rounded-2xl border flex items-center gap-2.5 text-xs transition-colors ${
                  isMe
                    ? "bg-black/15 hover:bg-black/25 border-white/15 text-white"
                    : "bg-[#f8f9fc] hover:bg-[#f1effe] border-[#eef0f6] text-[#18181b]"
                }`}
              >
                <FileText
                  className={`w-4 h-4 shrink-0 ${
                    isMe ? "text-white" : "text-[#6c63ff]"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{msg.fileName || "arquivo"}</p>
                  <span
                    className={`text-[10px] flex items-center gap-1 mt-0.5 ${
                      isMe ? "text-white/80" : "text-[#6c63ff]"
                    }`}
                  >
                    <Download className="w-3 h-3" />
                    <span>Baixar arquivo</span>
                  </span>
                </div>
              </a>
            </div>
          )}

          {/* 5. Mídia: Sticker */}
          {msg.mediaType === "sticker" && mediaUrl && (
            <div className="mb-2">
              <img
                src={mediaUrl}
                alt="Figurinha"
                loading="lazy"
                decoding="async"
                className="w-36 h-36 object-contain rounded-[18px]"
              />
            </div>
          )}

          {/* 6. Cartão de Contato Compartilhado (Estilo WhatsApp Web do print) */}
          {msg.contactCard && msg.contactCard.length > 0 && (
            <div className="space-y-2 mb-1 min-w-[250px] sm:min-w-[280px]">
              {msg.contactCard.map((c, idx) => {
                const isExpanded = expandedContactIdx === idx;
                return (
                  <div
                    key={`${c.name}-${idx}`}
                    className={`rounded-2xl border overflow-hidden ${
                      isMe
                        ? "bg-black/15 border-white/15 text-white"
                        : "bg-[#f8f9fc] border-[#eef0f6] text-[#18181b]"
                    }`}
                  >
                    <div className="p-3 flex items-center gap-3">
                      {c.avatar ? (
                        <img
                          src={c.avatar}
                          alt={c.name}
                          loading="lazy"
                          decoding="async"
                          className="w-11 h-11 rounded-full object-cover shrink-0 shadow-sm"
                        />
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                            isMe ? "bg-white text-[#6c63ff]" : "bg-[#ece8fd] text-[#4c1d95]"
                          }`}
                        >
                          {c.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold truncate">{c.name}</p>
                        {c.org && (
                          <p
                            className={`text-[11px] truncate ${
                              isMe ? "text-white/75" : "text-[#64748b]"
                            }`}
                          >
                            {c.org}
                          </p>
                        )}
                      </div>
                    </div>

                    {isExpanded && (c.phone || c.org) && (
                      <div
                        className={`px-3 pb-2.5 text-[11.5px] space-y-0.5 ${
                          isMe ? "text-white/85" : "text-[#475569]"
                        }`}
                      >
                        {c.phone && <p>Telefone: {c.phone}</p>}
                        {c.org && <p>Empresa: {c.org}</p>}
                      </div>
                    )}

                    <div
                      className={`grid grid-cols-2 border-t text-xs font-bold ${
                        isMe ? "border-white/15" : "border-[#eef0f6]"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!c.phone || !onStartContactChat}
                        onClick={() => c.phone && onStartContactChat?.(c.phone, c.name)}
                        className={`py-2.5 text-center transition-colors cursor-pointer disabled:opacity-40 border-r ${
                          isMe
                            ? "border-white/15 text-white hover:bg-white/10"
                            : "border-[#eef0f6] text-[#6c63ff] hover:bg-[#f1effe]"
                        }`}
                      >
                        Conversar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedContactIdx(isExpanded ? null : idx)
                        }
                        className={`py-2.5 text-center transition-colors cursor-pointer ${
                          isMe
                            ? "text-white hover:bg-white/10"
                            : "text-[#6c63ff] hover:bg-[#f1effe]"
                        }`}
                      >
                        {c.org ? "Mostrar empresa" : "Ver detalhes"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Message Text */}
          {msg.text &&
            !(msg.contactCard && msg.contactCard.length > 0) &&
            (!msg.mediaType ||
              (msg.mediaType === "image" &&
                msg.text !== "imagem.jpg" &&
                msg.text !== "[Mensagem]") ||
              (msg.mediaType === "video" &&
                msg.text !== "video.mp4" &&
                msg.text !== "[Mensagem]") ||
              (!["audio", "audio_ptt", "sticker", "image", "video"].includes(
                msg.mediaType
              ) &&
                !msg.text.startsWith("📎 "))) && (
              <div className="text-xs sm:text-[13.5px] leading-relaxed whitespace-pre-wrap break-words select-text">
                <span>
                  {textTruncInfo.isLong && !isTextExpanded
                    ? `${textTruncInfo.preview}...`
                    : msg.text}
                </span>
                {textTruncInfo.isLong && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = !isTextExpanded;
                      if (next) expandedMessageIdsCache.add(msg.id);
                      else expandedMessageIdsCache.delete(msg.id);
                      setIsTextExpanded(next);
                    }}
                    className={`inline-block ml-1.5 text-[12px] font-bold underline-offset-2 hover:underline cursor-pointer transition-colors ${
                      isMe
                        ? "text-[#a5f3fc] hover:text-white"
                        : "text-[#6c63ff] hover:text-[#5a52e0]"
                    }`}
                  >
                    {isTextExpanded ? "Mostrar menos" : "Ler mais"}
                  </button>
                )}
              </div>
            )}
            </>
          )}

          {/* Timestamp & Status Check */}
          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
              isInternalNote ? "text-[#a16207]" : isMe ? "text-white/75" : "text-[#94a3b8]"
            }`}
          >
            <span>{msg.timestamp}</span>
            {isMe && !isInternalNote && (
              <span className="inline-flex items-center">
                {msg.status === "failed" ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRetryMessage?.(msg);
                    }}
                    title={msg.errorText ? `${msg.errorText} — Clique para reenviar` : "Clique para tentar novamente"}
                    className="inline-flex items-center gap-1 text-red-200 hover:text-white font-bold underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Falha · Reenviar</span>
                  </button>
                ) : msg.status === "pending" ? (
                  <Check className="w-3.5 h-3.5 text-white/75" strokeWidth={2.2} />
                ) : msg.status === "read" ? (
                  <CheckCheck className="w-3.5 h-3.5 text-[#1e1b4b]" strokeWidth={2.6} />
                ) : (
                  <CheckCheck className="w-3.5 h-3.5 text-[#cbd5e1]/85" strokeWidth={2.2} />
                )}
              </span>
            )}
          </div>

          {myReaction && (
            <div className={`mt-1 flex ${isMe ? "justify-end" : "justify-start"}`}>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-white border border-[#eef0f6] shadow-sm text-xs">
                {myReaction}
              </span>
            </div>
          )}
        </div>

        {/* Botões de ação (aparecem à direita nas mensagens recebidas) */}
        {!isMe && !msg.deleted && (
          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity shrink-0">
            <button
              type="button"
              onClick={() => onReply(msg)}
              title="Responder mensagem"
              className="w-7 h-7 rounded-full bg-white border border-[#eef0f6] hover:bg-[#f1effe] text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center cursor-pointer shadow-sm"
            >
              <Reply className="w-3.5 h-3.5" />
            </button>
            {msg.text && (
              <button
                type="button"
                onClick={handleCopy}
                title="Copiar texto"
                className="w-7 h-7 rounded-full bg-white border border-[#eef0f6] hover:bg-[#f1effe] text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center cursor-pointer shadow-sm"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#16a34a]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
            {onDeleteMessage && !msg.id.startsWith("temp-") && (
              <button
                type="button"
                onClick={() => onDeleteMessage(msg, "local")}
                title="Apagar somente para mim"
                className="w-7 h-7 rounded-full bg-white border border-[#eef0f6] hover:bg-red-50 text-[#64748b] hover:text-red-500 flex items-center justify-center cursor-pointer shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            {!msg.id.startsWith("temp-") && (
              <div className="hidden sm:flex items-center bg-white border border-[#eef0f6] rounded-full px-1 py-0.5 shadow-sm gap-0.5">
                {["👍", "❤️", "😂", "🙏"].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => handleReact(em)}
                    className="w-6 h-6 rounded-full hover:bg-[#f1effe] text-xs flex items-center justify-center cursor-pointer"
                    title={`Reagir com ${em}`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

// ─── 3. Isolated Memoized Chat Input Footer (Dribbble Light Pill Bar) ────────
const QUICK_REPLY_TEMPLATES = [
  { cmd: "/ola", label: "Saudação inicial", text: "Olá {{nome}}, tudo bem? Como posso te ajudar hoje?" },
  { cmd: "/agenda", label: "Confirmar agenda", text: "Oi {{nome}}! Podemos agendar uma conversa rápida para alinharmos os próximos passos?" },
  { cmd: "/proposta", label: "Envio de proposta", text: "Olá {{nome}}, acabei de enviar sua proposta comercial. Qualquer dúvida estou por aqui!" },
  { cmd: "/followup", label: "Follow-up", text: "Oi {{nome}}, passando para saber se conseguiu analisar o que conversamos!" },
  { cmd: "/obrigado", label: "Agradecimento", text: "Muito obrigado, {{nome}}! Conte sempre com a nossa equipe." },
];

const DRAFTS_STORAGE_KEY = "@sumios:whatsapp-drafts-by-chat";

function readDraftsMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDraftForChat(chatId: string | null, text: string) {
  if (!chatId || typeof window === "undefined") return;
  try {
    const map = readDraftsMap();
    if (text) {
      map[chatId] = text;
    } else {
      delete map[chatId];
    }
    localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

interface ChatInputFooterProps {
  activeChatId: string | null;
  activeChatName: string;
  isSending: boolean;
  replyingTo: WhatsAppMessage | null;
  initialDraft?: string | null;
  onDraftConsumed?: () => void;
  onCancelReply: () => void;
  onSend: (
    text: string,
    attachment: AttachmentDraft | null,
    options?: { isInternalNote?: boolean }
  ) => void;
}

const ChatInputFooter = React.memo(function ChatInputFooter({
  activeChatId,
  activeChatName,
  isSending,
  replyingTo,
  initialDraft,
  onDraftConsumed,
  onCancelReply,
  onSend,
}: ChatInputFooterProps) {
  const [inputText, setInputText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [selectedAttachment, setSelectedAttachment] = useState<AttachmentDraft | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [fileAccept, setFileAccept] = useState<string>("*/*");
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [docsModalError, setDocsModalError] = useState<string | null>(null);
  const [sumiosDocs, setSumiosDocs] = useState<
    Array<{ id: string; title: string; subtitle: string; kind: "doc" | "sop"; base64?: string; textContent?: string; mimeType?: string }>
  >([]);
  const [isRecording, setIsRecording] = useState(false);

  const openFilePickerWithAccept = (accept: string) => {
    setFileAccept(accept);
    setShowAttachMenu(false);
    setTimeout(() => fileInputRef.current?.click(), 30);
  };

  const openSumiosDocsModal = () => {
    setShowAttachMenu(false);
    setDocsModalError(null);
    try {
      const items: Array<{
        id: string;
        title: string;
        subtitle: string;
        kind: "doc" | "sop";
        base64?: string;
        textContent?: string;
        mimeType?: string;
      }> = [];
      const rawDocs = typeof window !== "undefined" ? localStorage.getItem("@sumios:documents") : null;
      if (rawDocs) {
        const parsedDocs = JSON.parse(rawDocs);
        if (Array.isArray(parsedDocs)) {
          for (const d of parsedDocs) {
            items.push({
              id: d.id,
              title: d.name || "Documento",
              subtitle: `${d.clientName || "Geral"} · ${d.size || d.fileType || "Arquivo"}`,
              kind: "doc",
              base64: d.dataUrl || d.base64,
              textContent: d.content || `Documento SumiOS: ${d.name}\nCliente: ${d.clientName || "-"}\nCategoria: ${d.category || "-"}`,
              mimeType: d.mimeType || (d.fileType === "image" ? "image/png" : "application/pdf"),
            });
          }
        }
      }
      const rawSops = typeof window !== "undefined" ? localStorage.getItem("@sumios:sops") : null;
      if (rawSops) {
        const parsedSops = JSON.parse(rawSops);
        if (Array.isArray(parsedSops)) {
          for (const s of parsedSops) {
            items.push({
              id: s.id,
              title: s.title || "SOP",
              subtitle: `SOP · ${s.category || "Processo"}`,
              kind: "sop",
              textContent: s.content || s.description || s.title,
            });
          }
        }
      }
      setSumiosDocs(items);
    } catch {
      setSumiosDocs([]);
    }
    setShowDocsModal(true);
  };

  const handleSelectSumiosDoc = async (item: (typeof sumiosDocs)[number]) => {
    let dataUrl = item.base64;
    let resolvedMime = item.mimeType || "application/octet-stream";
    let resolvedSize = "SumiOS Docs";

    if (!dataUrl && item.kind === "doc") {
      try {
        const blob = await getDocumentBlob(item.id);
        if (blob) {
          resolvedMime = blob.type || resolvedMime;
          resolvedSize =
            blob.size < 1024 * 1024
              ? `${Math.max(1, Math.round(blob.size / 1024))} KB`
              : `${(blob.size / (1024 * 1024)).toFixed(1)} MB`;
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
        }
      } catch {}
    }

    if (dataUrl) {
      setSelectedAttachment({
        name: item.title,
        type: resolvedMime.startsWith("image/") ? "image" : "document",
        size: resolvedSize,
        base64: dataUrl,
        mimeType: resolvedMime,
      });
      setShowDocsModal(false);
      return;
    }

    if (item.kind === "sop") {
      const content = item.textContent || item.title;
      const b64 =
        typeof window !== "undefined"
          ? `data:text/plain;base64,${btoa(unescape(encodeURIComponent(content)))}`
          : "";
      setSelectedAttachment({
        name: `${item.title.replace(/\.[^.]+$/, "")}.txt`,
        type: "document",
        size: `${Math.max(1, Math.round(content.length / 1024))} KB`,
        base64: b64,
        mimeType: "text/plain",
      });
      setShowDocsModal(false);
      return;
    }

    setDocsModalError(
      "Este documento ainda não tem o arquivo real salvo. Reenvie-o na aba Documentos primeiro."
    );
  };
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [inputText]);

  const QUICK_EMOJIS = [
    "👍", "❤️", "😂", "🙏", "🔥", "👏",
    "🎉", "✅", "🚀", "👀", "😊", "🙌",
    "💯", "⚡", "📌", "💼", "📞", "💬",
    "😅", "🤔", "😍", "🥳", "👌", "✨",
  ];

  useEffect(() => {
    if (replyingTo) {
      textInputRef.current?.focus();
    }
  }, [replyingTo]);

  useEffect(() => {
    if (initialDraft) {
      setInputText(initialDraft);
      saveDraftForChat(activeChatId, initialDraft);
      onDraftConsumed?.();
      setTimeout(() => textInputRef.current?.focus(), 50);
    }
  }, [initialDraft, activeChatId, onDraftConsumed]);

  useEffect(() => {
    if (!activeChatId) return;
    if (initialDraft) return;
    const saved = readDraftsMap()[activeChatId] || "";
    setInputText(saved);
    setIsInternalNote(false);
  }, [activeChatId, initialDraft]);

  const handleInputChange = (val: string) => {
    setInputText(val);
    saveDraftForChat(activeChatId, val);
  };

  const quickReplyMatches = useMemo(() => {
    if (!inputText.startsWith("/") || selectedAttachment) return [];
    const needle = inputText.toLowerCase().trim();
    return QUICK_REPLY_TEMPLATES.filter(
      (t) => t.cmd.startsWith(needle) || t.label.toLowerCase().includes(needle.slice(1))
    );
  }, [inputText, selectedAttachment]);

  const applyQuickReply = (templateText: string) => {
    const firstName = (activeChatName || "").trim().split(" ")[0] || "cliente";
    const resolved = templateText.replace(/\{\{nome\}\}/gi, firstName);
    handleInputChange(resolved);
    setTimeout(() => textInputRef.current?.focus(), 20);
  };

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingSeconds(0);
      setShowEmojiPicker(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      alert("Permissão de microfone negada ou indisponível neste navegador.");
    }
  };

  const stopRecording = (sendAudio: boolean) => {
    const recorder = mediaRecorderRef.current;
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (!recorder) {
      setIsRecording(false);
      return;
    }
    recorder.onstop = () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (sendAudio && audioChunksRef.current.length > 0) {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = typeof reader.result === "string" ? reader.result : "";
          if (base64) {
            onSend("", {
              name: `audio-${Date.now()}.webm`,
              type: "audio",
              size: `${Math.max(1, Math.round(blob.size / 1024))} KB`,
              base64,
              mimeType: recorder.mimeType || "audio/webm",
            });
          }
        };
        reader.readAsDataURL(blob);
      }
      audioChunksRef.current = [];
    };
    if (recorder.state !== "inactive") recorder.stop();
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const isImg = file.type.startsWith("image/");
      const isAud = file.type.startsWith("audio/");
      const isVid = file.type.startsWith("video/");
      const sizeStr =
        file.size > 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(file.size / 1024))} KB`;

      const reader = new FileReader();
      reader.onload = () => {
        const base64Data = typeof reader.result === "string" ? reader.result : "";
        setSelectedAttachment({
          name: file.name,
          type: isImg ? "image" : isAud ? "audio" : isVid ? "video" : "document",
          size: sizeStr,
          base64: base64Data,
          mimeType: file.type || "application/octet-stream",
        });
      };
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() && !selectedAttachment) return;
    const text = inputText.trim();
    const att = selectedAttachment;
    const noteMode = isInternalNote && !att;
    setInputText("");
    saveDraftForChat(activeChatId, "");
    setSelectedAttachment(null);
    onSend(text, att, { isInternalNote: noteMode });
  };

  return (
    <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4 border-t border-[#eef0f6] bg-white shrink-0">
      {/* Barra de Reply acima do input */}
      {replyingTo && (
        <div
          className={`mb-2.5 px-3.5 py-2.5 rounded-2xl bg-[#f1effe] border border-[#e2defc] border-l-4 ${
            replyingTo.sender === "me" ? "border-l-[#6c63ff]" : "border-l-[#16a34a]"
          } flex items-center justify-between text-xs text-[#18181b]`}
        >
          <div className="min-w-0 pr-3 flex-1">
            <p
              className={`font-bold text-[12px] leading-snug ${
                replyingTo.sender === "me" ? "text-[#6c63ff]" : "text-[#16a34a]"
              }`}
            >
              {replyingTo.sender === "me" ? "Você" : activeChatName}
            </p>
            <p className="text-[#475569] line-clamp-2 text-[12.5px] leading-snug mt-0.5">
              {replyingTo.text || "[Mídia]"}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            title="Cancelar resposta"
            className="w-6 h-6 rounded-full hover:bg-black/5 text-[#64748b] hover:text-[#18181b] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Attachment Preview Bar */}
      {selectedAttachment && (
        <div className="mb-2.5 px-3.5 py-2 rounded-2xl bg-[#f4f5f9] border border-[#eef0f6] flex items-center justify-between text-xs text-[#18181b] max-w-md">
          <div className="flex items-center gap-2.5 truncate">
            {selectedAttachment.type === "image" && selectedAttachment.base64 ? (
              <img
                src={selectedAttachment.base64}
                alt={selectedAttachment.name}
                className="w-9 h-9 rounded-lg object-cover border border-black/10 shrink-0"
              />
            ) : (
              <Paperclip className="w-4 h-4 text-[#6c63ff] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-semibold truncate">{selectedAttachment.name}</p>
              <span className="text-[10.5px] text-[#64748b]">
                {selectedAttachment.size}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedAttachment(null)}
            className="hover:text-red-500 ml-3 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modal de Documentos do SumiOS */}
      {showDocsModal && (
        <div className="mb-2.5 p-3.5 rounded-2xl bg-white border border-[#eef0f6] shadow-2xl max-w-md">
          <div className="flex items-center justify-between mb-2.5">
            <div>
              <p className="text-xs font-extrabold text-[#18181b]">
                Enviar da aba Documentos
              </p>
              <p className="text-[10.5px] text-[#64748b]">
                Contratos, arquivos e SOPs salvos no SumiOS
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDocsModal(false)}
              className="w-6 h-6 rounded-full hover:bg-[#f4f5f9] text-[#64748b] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {docsModalError && (
            <div className="mb-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
              {docsModalError}
            </div>
          )}
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {sumiosDocs.length === 0 ? (
              <p className="text-xs text-[#94a3b8] py-4 text-center">
                Nenhum documento encontrado na aba Documentos ainda.
              </p>
            ) : (
              sumiosDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => handleSelectSumiosDoc(doc)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#f1effe] border border-transparent hover:border-[#e2defc] flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#6c63ff] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#18181b] truncate">{doc.title}</p>
                    <p className="text-[10.5px] text-[#64748b] truncate">{doc.subtitle}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Menu de Escolha do Tipo de Anexo */}
      {showAttachMenu && !isRecording && (
        <div className="mb-2.5 p-2 rounded-2xl bg-white border border-[#eef0f6] shadow-xl flex flex-col gap-1 max-w-[250px]">
          <button
            type="button"
            onClick={() => openFilePickerWithAccept("image/*,video/*")}
            className="w-full px-3 py-2 rounded-xl hover:bg-[#f1effe] text-xs font-semibold text-[#18181b] flex items-center gap-2.5 cursor-pointer text-left"
          >
            <ImageIcon className="w-4 h-4 text-[#6c63ff]" />
            <span>Fotos e vídeos</span>
          </button>
          <button
            type="button"
            onClick={() => openFilePickerWithAccept(".pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.csv,application/*")}
            className="w-full px-3 py-2 rounded-xl hover:bg-[#f1effe] text-xs font-semibold text-[#18181b] flex items-center gap-2.5 cursor-pointer text-left"
          >
            <FileText className="w-4 h-4 text-[#3b82f6]" />
            <span>Documento do computador</span>
          </button>
          <button
            type="button"
            onClick={() => openFilePickerWithAccept("audio/*")}
            className="w-full px-3 py-2 rounded-xl hover:bg-[#f1effe] text-xs font-semibold text-[#18181b] flex items-center gap-2.5 cursor-pointer text-left"
          >
            <Music className="w-4 h-4 text-[#16a34a]" />
            <span>Áudio</span>
          </button>
          <div className="h-[1px] bg-[#eef0f6] my-0.5" />
          <button
            type="button"
            onClick={openSumiosDocsModal}
            className="w-full px-3 py-2 rounded-xl bg-[#f1effe]/70 hover:bg-[#ece8fd] text-xs font-bold text-[#6c63ff] flex items-center gap-2.5 cursor-pointer text-left"
          >
            <FolderKanban className="w-4 h-4 text-[#6c63ff]" />
            <span>Puxar da aba Documentos</span>
          </button>
        </div>
      )}

      {/* Popover leve de Emojis Rápidos */}
      {showEmojiPicker && !isRecording && (
        <div className="mb-2.5 p-2.5 rounded-2xl bg-white border border-[#eef0f6] shadow-xl grid grid-cols-8 gap-1 max-w-[280px]">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                setInputText((prev) => `${prev}${em}`);
                textInputRef.current?.focus();
              }}
              className="w-8 h-8 rounded-lg hover:bg-[#f1effe] flex items-center justify-center text-base transition-colors cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {isRecording ? (
        <div className="rounded-[20px] bg-[#fff1f2] border border-[#fecdd3] px-3 py-1.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-xs font-bold text-red-600 tabular-nums">
              Gravando áudio · {formatAudioSeconds(recordingSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stopRecording(false)}
              title="Cancelar gravação"
              className="w-8 h-8 rounded-full bg-white hover:bg-red-50 text-red-500 flex items-center justify-center border border-red-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stopRecording(true)}
              title="Enviar áudio"
              className="w-9 h-9 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white flex items-center justify-center shadow-md cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[#f4f5f9] border border-[#eef0f6] focus-within:border-[#6c63ff]/50 focus-within:bg-white px-3 py-1.5 flex items-end gap-1.5 transition-all"
        >
          <button
            type="button"
            onClick={() => {
              setShowAttachMenu((v) => !v);
              setShowEmojiPicker(false);
            }}
            title="Escolher tipo de anexo"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              showAttachMenu
                ? "bg-[#f1effe] text-[#6c63ff]"
                : "hover:bg-black/5 text-[#64748b] hover:text-[#18181b]"
            }`}
          >
            <Paperclip className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setShowEmojiPicker((v) => !v);
              setShowAttachMenu(false);
            }}
            title="Inserir emoji"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              showEmojiPicker
                ? "bg-[#f1effe] text-[#6c63ff]"
                : "hover:bg-black/5 text-[#64748b] hover:text-[#18181b]"
            }`}
          >
            <Smile className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsInternalNote((v) => !v)}
            title={isInternalNote ? "Desativar nota interna" : "Nota interna (visível apenas para a equipe)"}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isInternalNote
                ? "bg-[#fef3c7] text-[#b45309] ring-1 ring-[#f59e0b]"
                : "hover:bg-black/5 text-[#64748b] hover:text-[#18181b]"
            }`}
          >
            <Lock className="w-4 h-4" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept={fileAccept}
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="relative flex-1 flex items-center">
            {quickReplyMatches.length > 0 && (
              <div className="absolute bottom-11 left-0 right-0 bg-white border border-[#eef0f6] rounded-2xl shadow-xl p-1.5 z-30 max-h-52 overflow-y-auto">
                {quickReplyMatches.map((tpl) => (
                  <button
                    key={tpl.cmd}
                    type="button"
                    onClick={() => applyQuickReply(tpl.text)}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#f1effe] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#6c63ff] shrink-0">{tpl.cmd}</span>
                    <span className="text-xs text-[#475569] truncate flex-1">{tpl.label}</span>
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={textInputRef}
              rows={1}
              placeholder={
                isInternalNote
                  ? "Nota interna (não será enviada ao WhatsApp)..."
                  : "Escreva sua mensagem ou digite / para respostas rápidas..."
              }
              value={inputText}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              className="w-full bg-transparent px-2 py-2 text-xs sm:text-sm text-[#18181b] placeholder-[#94a3b8] outline-none resize-none leading-relaxed max-h-[160px] overflow-y-auto"
            />
          </div>

          {inputText.trim() || selectedAttachment ? (
            <button
              type="submit"
              disabled={isSending}
              title="Enviar mensagem"
              className="w-9 h-9 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 shrink-0 shadow-md shadow-[#6c63ff]/25 cursor-pointer"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" strokeWidth={2.3} />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={startRecording}
              disabled={isSending}
              title="Gravar mensagem de voz"
              className="w-9 h-9 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 shrink-0 shadow-md shadow-[#6c63ff]/25 cursor-pointer"
            >
              <Mic className="w-4 h-4" strokeWidth={2.2} />
            </button>
          )}
        </form>
      )}
    </div>
  );
});

// ─── Main WhatsApp Page Component ────────────────────────────────────────────
export default function WhatsAppPage() {
  const [status, setStatus] = useState<WhatsAppConnectionStatus>("disconnected");
  const [rawStatus, setRawStatus] = useState<WhatsAppConnectionStatus>("disconnected");
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(true);
  const [profile, setProfile] = useState<WhatsAppProfile | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [loadingQr, setLoadingQr] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    type: "info" | "success" | "error";
    message: string;
  } | null>(null);
  const [isResolvingChat, setIsResolvingChat] = useState(false);

  // Chats & Active chat state
  const [chats, setChats] = useState<WhatsAppChat[]>([]);
  const [customLists, setCustomLists] = useState<string[]>(["Leads Quentes", "Clientes"]);
  const [whatsappLabels, setWhatsappLabels] = useState<WhatsAppLabel[]>([]);
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState("#00a884");
  const [activeFilter, setActiveFilter] = useState<ChatFilterTab>("all");
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [bulkSubmenu, setBulkSubmenu] = useState<"funnel" | "list" | null>(null);
  const confirm = useConfirm();
  const [pendingDraft, setPendingDraft] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedDraft = sessionStorage.getItem("@sumios:whatsapp-draft");
      if (savedDraft) {
        setPendingDraft(savedDraft);
        sessionStorage.removeItem("@sumios:whatsapp-draft");
      }
    } catch {}
  }, []);

  const pendingOpenTargetRef = useRef<{ jid?: string; phone?: string; name?: string } | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const chatId = params.get("chatId") || undefined;
    const phone = params.get("phone") || undefined;
    const name = params.get("name") || undefined;
    if (chatId || phone) {
      pendingOpenTargetRef.current = { jid: chatId, phone, name };
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);
  const [mobileView, setMobileView] = useState<"list" | "chat">("list");
  const [showInfoPanel, setShowInfoPanel] = useState<boolean>(true);
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      setShowInfoPanel(false);
    }
  }, []);
  const [avatarViewerUrl, setAvatarViewerUrl] = useState<string | null>(null);
  const [showRailListsPopover, setShowRailListsPopover] = useState<boolean>(false);

  useEffect(() => {
    if (!avatarViewerUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAvatarViewerUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [avatarViewerUrl]);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [visibleMsgLimit, setVisibleMsgLimit] = useState<number>(50);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [floatingDateLabel, setFloatingDateLabel] = useState<string | null>(null);
  const [showFloatingDate, setShowFloatingDate] = useState(false);
  const scrollDateHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevScrollTopRef = useRef<number>(0);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setShowFloatingDate(false);
    setFloatingDateLabel(null);
    prevScrollTopRef.current = 0;
  }, [activeChatId]);

  // Integração real com a aba Leads (@sumios:leads-columns-v2 & @sumios:leads-data-v2)
  const [leadsColumns, setLeadsColumns] = useState<Column[]>(DEFAULT_LEADS_COLUMNS);
  const [leadsData, setLeadsData] = useState<Lead[]>([]);
  const inFlightLeadMutationsRef = useRef(0);
  const lastLeadMutationAtRef = useRef(0);
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [showAssignLeadPicker, setShowAssignLeadPicker] = useState(false);
  const [assignLeadSearch, setAssignLeadSearch] = useState("");
  const [assigningLeadId, setAssigningLeadId] = useState<string | null>(null);
  const [ownerDraft, setOwnerDraft] = useState("");
  const [savingOwner, setSavingOwner] = useState(false);
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduleTime, setScheduleTime] = useState("10:00");
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleFeedback, setScheduleFeedback] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    tone: "danger" | "primary";
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "Tem certeza?",
    message: "",
    tone: "danger",
    onConfirm: () => {},
  });

  const openConfirm = useCallback(
    (opts: {
      title?: string;
      message: string;
      tone?: "danger" | "primary";
      onConfirm: () => void;
    }) => {
      setConfirmState({
        isOpen: true,
        title: opts.title || "Tem certeza?",
        message: opts.message,
        tone: opts.tone || "danger",
        onConfirm: opts.onConfirm,
      });
    },
    []
  );

  const loadLeadsFromStorage = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const rawCols = localStorage.getItem("@sumios:leads-columns-v2");
      if (rawCols) {
        const parsedCols = JSON.parse(rawCols);
        if (Array.isArray(parsedCols) && parsedCols.length > 0) {
          setLeadsColumns([...parsedCols].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
        }
      }
      const rawLeads = localStorage.getItem("@sumios:leads-data-v2");
      if (rawLeads) {
        const parsedLeads = JSON.parse(rawLeads);
        if (Array.isArray(parsedLeads)) {
          setLeadsData(parsedLeads.map(normalizeLeadRecord));
        }
      }
    } catch {}
  }, []);

  const loadLeadsFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/leads", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.ok && Array.isArray(json.leads)) {
        if (
          inFlightLeadMutationsRef.current > 0 ||
          Date.now() - lastLeadMutationAtRef.current < 5000
        ) {
          return;
        }
        const normalized = json.leads.map(normalizeLeadRecord);
        setLeadsData((prev) => {
          const merged = normalized.map((srv: Lead) => {
            if (srv.value > 0) return srv;
            const localMatch = prev.find((p) => p.id === srv.id);
            if (localMatch && localMatch.value > 0) {
              return { ...srv, value: localMatch.value };
            }
            return srv;
          });
          try {
            localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(merged));
          } catch {}
          return merged;
        });
        if (Array.isArray(json.columns) && json.columns.length > 0) {
          const sorted = [...json.columns].sort((a: Column, b: Column) => (a.order ?? 0) - (b.order ?? 0));
          setLeadsColumns(sorted);
          try {
            localStorage.setItem("@sumios:leads-columns-v2", JSON.stringify(sorted));
          } catch {}
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadLeadsFromStorage();
    void loadLeadsFromServer();
    const onFocus = () => {
      loadLeadsFromStorage();
      void loadLeadsFromServer();
    };
    const onSync = (ev?: Event) => {
      const detail = (ev as CustomEvent | undefined)?.detail;
      if (detail?.source === "whatsapp-page") return;
      if (
        inFlightLeadMutationsRef.current > 0 ||
        Date.now() - lastLeadMutationAtRef.current < 5000
      ) {
        return;
      }
      if (!detail?.scope || detail?.scope === "bootstrap") {
        void loadLeadsFromServer();
        return;
      }
      if (detail?.scope === "leads") {
        loadLeadsFromStorage();
      }
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("sumios:data-sync", onSync);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("sumios:data-sync", onSync);
    };
  }, [loadLeadsFromStorage, loadLeadsFromServer]);

  useEffect(() => {
    setShowAssignLeadPicker(false);
    setAssignLeadSearch("");
  }, [activeChatId]);

  const activeChatLead = useMemo(() => {
    if (!activeChatId) return null;
    const currentChat = chats.find((c) => c.id === activeChatId);
    return findLeadForChat(currentChat ?? { id: activeChatId }, leadsData);
  }, [activeChatId, chats, leadsData]);

  const stageChatCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of chats) {
      if (c.archived) continue;
      const lead = findLeadForChat(c, leadsData);
      if (lead?.columnId) {
        map[lead.columnId] = (map[lead.columnId] ?? 0) + 1;
      }
    }
    return map;
  }, [chats, leadsData]);

  const persistLeads = useCallback((nextLeads: Lead[]) => {
    const normalized = nextLeads.map(normalizeLeadRecord);
    setLeadsData(normalized);
    try {
      localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(normalized));
      window.dispatchEvent(
        new CustomEvent("sumios:data-sync", { detail: { scope: "leads", source: "whatsapp-page" } })
      );
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "leads", ts: Date.now() });
        ch.close();
      }
    } catch {}
  }, []);

  const handleMoveContactToLeadColumn = useCallback(
    (columnId: string) => {
      if (!activeChatId) return;
      const currentChat = chats.find((c) => c.id === activeChatId);
      const contactName = currentChat?.name || activeChatId.split("@")[0];
      const contactPhone = currentChat?.number || activeChatId.split("@")[0];
      const todayStr = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
      const colObj = leadsColumns.find((c) => c.id === columnId);

      if (activeChatLead) {
        const prevLeads = leadsData;
        const updated = leadsData.map((l) =>
          l.id === activeChatLead.id
            ? {
                ...l,
                columnId,
                whatsappChatId: activeChatId,
                phone: l.phone || contactPhone,
                updatedAt: todayStr,
              }
            : l
        );
        persistLeads(updated);
        inFlightLeadMutationsRef.current += 1;
        lastLeadMutationAtRef.current = Date.now();
        fetch("/api/leads", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leadId: activeChatLead.id,
            columnId,
            columnTitle: colObj?.title || columnId,
          }),
        })
          .then(async (res) => {
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) {
              persistLeads(prevLeads);
              console.error("Erro ao mover lead no WhatsApp:", json?.error || res.statusText);
            }
          })
          .catch(() => {
            persistLeads(prevLeads);
          })
          .finally(() => {
            inFlightLeadMutationsRef.current = Math.max(0, inFlightLeadMutationsRef.current - 1);
            lastLeadMutationAtRef.current = Date.now();
          });
      } else {
        const prevLeads = leadsData;
        const newLead: Lead = {
          id: `lead-${Date.now()}`,
          title: `Atendimento · ${contactName}`,
          clientName: contactName,
          value: 0,
          columnId,
          source: "WhatsApp",
          updatedAt: todayStr,
          whatsappChatId: activeChatId,
          phone: contactPhone,
        };
        persistLeads([newLead, ...leadsData]);
        inFlightLeadMutationsRef.current += 1;
        lastLeadMutationAtRef.current = Date.now();
        fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lead: newLead,
            columnTitle: colObj?.title || columnId,
          }),
        })
          .then(async (res) => {
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) {
              persistLeads(prevLeads);
              console.error("Erro ao criar lead pelo WhatsApp:", json?.error || res.statusText);
            }
          })
          .catch(() => {
            persistLeads(prevLeads);
          })
          .finally(() => {
            inFlightLeadMutationsRef.current = Math.max(0, inFlightLeadMutationsRef.current - 1);
            lastLeadMutationAtRef.current = Date.now();
          });
      }
    },
    [activeChatId, activeChatLead, chats, leadsColumns, leadsData, persistLeads]
  );

  const handleAssignContactToLeadCard = useCallback(
    async (targetLeadId: string | null) => {
      if (!activeChatId) return;
      const currentChat = chats.find((c) => c.id === activeChatId);
      const contactPhone = currentChat?.number || activeChatId.split("@")[0];
      const todayStr = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

      if (!targetLeadId) {
        if (!activeChatLead) return;
        const prevLeads = leadsData;
        const previousId = activeChatLead.id;
        setAssigningLeadId(previousId);
        const updated = leadsData.map((l) =>
          l.id === previousId ? { ...l, whatsappChatId: undefined, updatedAt: todayStr } : l
        );
        persistLeads(updated);
        try {
          const res = await fetch("/api/leads", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "link_whatsapp",
              leadId: previousId,
              whatsappChatId: null,
            }),
          });
          if (!res.ok) persistLeads(prevLeads);
        } catch {
          persistLeads(prevLeads);
        }
        setAssigningLeadId(null);
        return;
      }

      const prevLeads = leadsData;
      setAssigningLeadId(targetLeadId);
      const updated = leadsData.map((l) => {
        if (l.id === targetLeadId) {
          return {
            ...l,
            whatsappChatId: activeChatId,
            phone: l.phone || contactPhone,
            updatedAt: todayStr,
          };
        }
        if (l.whatsappChatId === activeChatId) {
          return { ...l, whatsappChatId: undefined };
        }
        return l;
      });
      persistLeads(updated);
      setShowAssignLeadPicker(false);
      setAssignLeadSearch("");

      try {
        const res = await fetch("/api/leads", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "link_whatsapp",
            leadId: targetLeadId,
            whatsappChatId: activeChatId,
            phone: contactPhone,
          }),
        });
        if (!res.ok) persistLeads(prevLeads);
      } catch {
        persistLeads(prevLeads);
      }
      setAssigningLeadId(null);
    },
    [activeChatId, activeChatLead, chats, leadsData, persistLeads]
  );

  const handleSaveLeadFromWhatsApp = useCallback(
    async (payload: Omit<Lead, "id" | "updatedAt"> & { id?: string }) => {
      const currentChat = chats.find((c) => c.id === activeChatId);
      const contactPhone = currentChat?.number || (activeChatId ? activeChatId.split("@")[0] : "");
      const todayStr = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
      const colObj = leadsColumns.find((c) => c.id === payload.columnId);
      const incomingVal = Number(payload.value);

      const prevLeads = leadsData;
      let leadToPersist: Lead;
      if (payload.id) {
        const existingLead = leadsData.find((l) => l.id === payload.id);
        const safeValue =
          Number.isFinite(incomingVal) && incomingVal > 0
            ? incomingVal
            : existingLead && Number(existingLead.value) > 0
              ? Number(existingLead.value)
              : Number.isFinite(incomingVal)
                ? incomingVal
                : 0;

        leadToPersist = {
          ...(existingLead || ({} as Lead)),
          ...payload,
          id: payload.id,
          value: safeValue,
          whatsappChatId: activeChatId || existingLead?.whatsappChatId || payload.whatsappChatId,
          phone: payload.phone || existingLead?.phone || contactPhone || undefined,
          updatedAt: todayStr,
        };

        const updated = existingLead
          ? leadsData.map((l) => (l.id === payload.id ? leadToPersist : l))
          : [leadToPersist, ...leadsData];
        persistLeads(updated);
      } else {
        leadToPersist = {
          ...payload,
          id: `lead-${Date.now()}`,
          value: Number.isFinite(incomingVal) ? incomingVal : 0,
          updatedAt: todayStr,
          whatsappChatId: activeChatId || undefined,
          phone: payload.phone || contactPhone || undefined,
        };
        persistLeads([leadToPersist, ...leadsData]);
      }

      inFlightLeadMutationsRef.current += 1;
      lastLeadMutationAtRef.current = Date.now();
      try {
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lead: {
              ...leadToPersist,
              amount_cents: Math.round(Number(leadToPersist.value || 0) * 100),
            },
            columnTitle: colObj?.title || payload.columnId,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          persistLeads(prevLeads);
          console.error("Erro ao salvar lead pelo WhatsApp:", json?.error || res.statusText);
        }
      } catch (err) {
        persistLeads(prevLeads);
        console.error("Erro de rede ao salvar lead pelo WhatsApp:", err);
      } finally {
        inFlightLeadMutationsRef.current = Math.max(0, inFlightLeadMutationsRef.current - 1);
        lastLeadMutationAtRef.current = Date.now();
      }
    },
    [activeChatId, chats, leadsColumns, leadsData, persistLeads]
  );

  const handleDeleteLeadFromWhatsApp = useCallback(
    (id: string) => {
      const prevLeads = leadsData;
      persistLeads(leadsData.filter((l) => l.id !== id));
      setShowLeadModal(false);
      fetch(`/api/leads?id=${encodeURIComponent(id)}`, { method: "DELETE" })
        .then(async (res) => {
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.ok) {
            persistLeads(prevLeads);
            console.error("Erro ao excluir lead pelo WhatsApp:", json?.error || res.statusText);
          }
        })
        .catch(() => {
          persistLeads(prevLeads);
        });
    },
    [leadsData, persistLeads]
  );

  const handleDeleteMessage = useCallback(
    (msg: WhatsAppMessage, mode: "everyone" | "local" = "everyone") => {
      const isLocalOnly = mode === "local";
      openConfirm({
        title: "Tem certeza?",
        message: isLocalOnly
          ? "Deseja remover esta mensagem apenas deste dispositivo?"
          : "Deseja apagar esta mensagem para todos?",
        tone: "danger",
        onConfirm: async () => {
          const prevMessages = messages;
          const nowIso = new Date().toISOString();
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    deleted: true,
                    deletedScope: isLocalOnly ? "local" : "everyone",
                    deletedAt: nowIso,
                    text: "",
                    mediaUrl: null,
                    mediaType: null,
                    fileName: null,
                    contactCard: undefined,
                    replyTo: null,
                  }
                : m
            )
          );
          try {
            const res = await fetch("/api/whatsapp/message-action", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chatId: msg.chatId,
                messageId: msg.id,
                action: isLocalOnly ? "deleteForMe" : "deleteForEveryone",
                payload: { fromMe: msg.sender === "me" },
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) {
              setMessages(prevMessages);
              openConfirm({
                title: "Erro ao apagar",
                message: data.error || "Não foi possível apagar a mensagem.",
                tone: "danger",
                onConfirm: () => {},
              });
            }
          } catch {
            setMessages(prevMessages);
            openConfirm({
              title: "Erro de conexão",
              message: "Falha de conexão ao apagar mensagem.",
              tone: "danger",
              onConfirm: () => {},
            });
          }
        },
      });
    },
    [messages, openConfirm]
  );

  // Reply & Highlight state
  const [replyingTo, setReplyingTo] = useState<WhatsAppMessage | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [loadingOlderHistory, setLoadingOlderHistory] = useState<boolean>(false);
  const skipNextBottomScrollRef = useRef<boolean>(false);

  // Presence state ("composing" | "recording" | "available" | "unavailable")
  const [presenceByChat, setPresenceByChat] = useState<Record<string, string>>({});
  const presenceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // New Chat Modal state
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [contacts, setContacts] = useState<WhatsAppContactItem[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [newChatQuery, setNewChatQuery] = useState("");

  // Action Menu state
  const [openMenuChatId, setOpenMenuChatId] = useState<string | null>(null);
  const [menuSource, setMenuSource] = useState<"list" | "header" | null>(null);
  const [activeSubmenu, setActiveSubmenu] = useState<"mute" | "lists" | null>(null);
  const [newListName, setNewListName] = useState("");

  // Local optimistic attachment media cache (for temp-... messages before server ACK)
  const [loadedMedia, setLoadedMedia] = useState<Record<string, string>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatsListRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const prevChatIdRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(0);
  const activeChatIdRef = useRef<string | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const hasInitialSyncedRef = useRef<boolean>(false);
  const lastSyncTriggerAtRef = useRef<number>(0);
  const lastSseEventAtRef = useRef<number>(0);
  const fetchChatsInFlightRef = useRef<Promise<void> | null>(null);
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const syncFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const locallyReadAtRef = useRef<Record<string, number>>({});
  const chatsRef = useRef<WhatsAppChat[]>([]);
  const avatarRefreshTriedRef = useRef<Set<string>>(new Set());
  const [businessProfile, setBusinessProfile] = useState<{
    isBusiness: boolean;
    isVerified?: boolean;
    verifiedName?: string | null;
    category?: string | null;
    description?: string | null;
    address?: string | null;
    website?: string[];
  } | null>(null);
  const [editingContactName, setEditingContactName] = useState(false);
  const [editingNameDraft, setEditingNameDraft] = useState("");

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  useEffect(() => {
    setEditingContactName(false);
    setBusinessProfile(null);
    if (!activeChatId || activeChatId.endsWith("@g.us")) return;
    let cancelled = false;
    fetch(`/api/whatsapp/business-profile?chatId=${encodeURIComponent(activeChatId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setBusinessProfile(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeChatId]);

  const handleAvatarError = useCallback((chatId: string, failedUrl: string) => {
    const key = `${chatId}:${failedUrl}`;
    if (avatarRefreshTriedRef.current.has(key)) return;
    avatarRefreshTriedRef.current.add(key);
    void fetch("/api/whatsapp/chat-action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId, action: "refreshAvatar" }),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  // Close action menu on outside click
  useEffect(() => {
    const handleClickOutside = () => {
      setOpenMenuChatId(null);
      setMenuSource(null);
      setActiveSubmenu(null);
      setShowRailListsPopover(false);
    };
    if (openMenuChatId || showRailListsPopover) {
      window.addEventListener("click", handleClickOutside);
      return () => window.removeEventListener("click", handleClickOutside);
    }
  }, [openMenuChatId, showRailListsPopover]);

  // Helper to format a chat object
  const buildChatObject = useCallback((c: any, index: number): WhatsAppChat => {
    const name = c.name || c.number || c.id?.split("@")[0] || "Contato";
    const initials =
      c.initials ||
      (name.includes(" ")
        ? `${name.split(" ")[0][0] || ""}${name.split(" ")[1][0] || ""}`.toUpperCase()
        : name.slice(0, 2).toUpperCase());
    const color = c.color || PASTEL_COLORS[index % PASTEL_COLORS.length];

    const isGroup = !!c.isGroup || Boolean(c.id?.endsWith("@g.us"));

    return {
      id: c.id,
      name,
      number: c.number || c.id.split("@")[0],
      avatar: c.avatar || undefined,
      initials,
      color,
      lastMessage: c.lastMessage || "",
      timestamp: c.timestamp || "",
      _ts: Number(c._ts) || 0,
      unreadCount: c.unreadCount || 0,
      online: !isGroup && Boolean(c.online),
      isGroup,
      archived: Boolean(c.archived),
      pinned: Boolean(c.pinned),
      muted: Boolean(c.muted),
      muteEndTime: Number(c.muteEndTime) || 0,
      isFavorite: Boolean(c.isFavorite),
      isBlocked: Boolean(c.isBlocked),
      lists: Array.isArray(c.lists) ? c.lists : [],
      labels: Array.isArray(c.labels) ? c.labels : [],
    };
  }, []);

  const mergeStabilizedChats = useCallback(
    (prev: WhatsAppChat[], formattedChats: WhatsAppChat[]): WhatsAppChat[] => {
      const dedupById = new Map<string, WhatsAppChat>();
      for (const item of formattedChats) {
        const existing = dedupById.get(item.id);
        if (!existing || (item._ts || 0) >= (existing._ts || 0)) {
          dedupById.set(item.id, item);
        }
      }
      const uniqueFormatted = Array.from(dedupById.values());
      const prevMap = new Map(prev.map((p) => [p.id, p]));
      const nowSec = Math.floor(Date.now() / 1000);

      const stabilized = uniqueFormatted.map((fc) => {
        const p = prevMap.get(fc.id);
        if (!p) return fc;

        const mergedAvatar = fc.avatar || p.avatar;
        const isNewNumeric = /^\d+$/.test((fc.name || "").trim());
        const isPrevNumeric = /^\d+$/.test((p.name || "").trim());
        const mergedName = isNewNumeric && !isPrevNumeric ? p.name : fc.name;

        const localReadTs = locallyReadAtRef.current[fc.id] || 0;
        const keepReadZero =
          localReadTs > 0 && nowSec - localReadTs < 20 && (fc._ts || 0) <= localReadTs;
        const mergedUnread = keepReadZero ? 0 : fc.unreadCount;

        const mergedLabels = fc.labels && fc.labels.length > 0 ? fc.labels : p.labels;
        const labelsSame =
          (p.labels?.length || 0) === (mergedLabels?.length || 0) &&
          (p.labels || []).every((l, idx) => l === mergedLabels?.[idx]);

        if (
          p.name === mergedName &&
          p.avatar === mergedAvatar &&
          p.lastMessage === fc.lastMessage &&
          p.timestamp === fc.timestamp &&
          p.unreadCount === mergedUnread &&
          p.archived === fc.archived &&
          p.pinned === fc.pinned &&
          p.isFavorite === fc.isFavorite &&
          p.isBlocked === fc.isBlocked &&
          p.online === fc.online &&
          labelsSame
        ) {
          return p;
        }

        return {
          ...fc,
          name: mergedName,
          avatar: mergedAvatar,
          unreadCount: mergedUnread,
          labels: mergedLabels,
        };
      });

      const manualChats = prev.filter(
        (p) => p._ts === -1 && !stabilized.some((fc) => fc.id === p.id)
      );
      const next = [...manualChats, ...stabilized];
      if (
        next.length === prev.length &&
        next.every((item, idx) => item === prev[idx])
      ) {
        return prev;
      }
      return next;
    },
    []
  );

  const mergeStabilizedMessages = useCallback(
    (prev: WhatsAppMessage[], incoming: WhatsAppMessage[]): WhatsAppMessage[] => {
      if (incoming.length === 0 && prev.length > 0) {
        // Evita piscar/apagar conversa aberta em caso de resposta vazia transitória
        return prev;
      }
      const prevMap = new Map(prev.map((m) => [m.id, m]));
      const stabilized = incoming.map((nm) => {
        const pm = prevMap.get(nm.id);
        if (!pm) return nm;
        if (
          pm.text === nm.text &&
          pm.status === nm.status &&
          pm.timestamp === nm.timestamp &&
          pm.mediaUrl === nm.mediaUrl &&
          pm.mediaType === nm.mediaType &&
          pm.fileName === nm.fileName &&
          Boolean(pm.deleted) === Boolean(nm.deleted) &&
          pm.deletedScope === nm.deletedScope
        ) {
          return pm;
        }
        return nm;
      });
      // Preservar mensagens otimistas locais recentes ainda não refletidas no servidor
      const nowSec = Math.floor(Date.now() / 1000);
      const pendingLocal = prev.filter(
        (pm) =>
          pm.id.startsWith("temp-") &&
          nowSec - (pm._ts || 0) < 30 &&
          !stabilized.some((sm) => sm.id === pm.id)
      );
      const next = [...stabilized, ...pendingLocal];
      if (
        next.length === prev.length &&
        next.every((item, idx) => item === prev[idx])
      ) {
        return prev;
      }
      return next;
    },
    []
  );

  // Fetch conversations (deduplicated single-flight + stable merge to eliminate flicker)
  const fetchChats = useCallback(async () => {
    if (fetchChatsInFlightRef.current) {
      return fetchChatsInFlightRef.current;
    }

    const promise = (async () => {
      try {
        const res = await fetch("/api/whatsapp/chats");
        if (res.ok) {
          const data = await res.json();
          const chatList: any[] = Array.isArray(data) ? data : data.chats || [];
          if (Array.isArray(data.customLists)) {
            setCustomLists(data.customLists);
          }
          if (Array.isArray(data.labels)) {
            setWhatsappLabels(data.labels);
          }
          const formattedChats: WhatsAppChat[] = chatList.map((c, i) => buildChatObject(c, i));
          setChats((prev) => mergeStabilizedChats(prev, formattedChats));
        }
      } catch (err) {
        console.error("Erro ao carregar conversas:", err);
      } finally {
        fetchChatsInFlightRef.current = null;
      }
    })();

    fetchChatsInFlightRef.current = promise;
    return promise;
  }, [buildChatObject, mergeStabilizedChats]);

  // Fetch messages for active chat
  const fetchMessages = useCallback(
    async (chatId: string, showLoading = false) => {
      try {
        if (showLoading) {
          setLoadingMessages(true);
        }
        const res = await fetch(`/api/whatsapp/messages?chatId=${encodeURIComponent(chatId)}`);
        if (res.ok) {
          const data = await res.json();
          if (activeChatIdRef.current !== chatId) return;
          const msgList: WhatsAppMessage[] = Array.isArray(data) ? data : data.messages || [];
          setMessages((prev) =>
            showLoading ? msgList : mergeStabilizedMessages(prev, msgList)
          );
        }
      } catch (err) {
        console.error("Erro ao carregar mensagens:", err);
      } finally {
        if (showLoading && activeChatIdRef.current === chatId) {
          setLoadingMessages(false);
        }
      }
    },
    [mergeStabilizedMessages]
  );

  // Real Force Sync Button handler (POST /api/whatsapp/sync)
  const handleForceSync = useCallback(
    async (silent = false) => {
      if (syncInFlightRef.current) {
        return syncInFlightRef.current;
      }

      const run = (async () => {
        try {
          if (syncFeedbackTimerRef.current) {
            clearTimeout(syncFeedbackTimerRef.current);
            syncFeedbackTimerRef.current = null;
          }
          if (!silent) {
            setIsSyncing(true);
            setSyncFeedback({
              type: "info",
              message: "Sincronizando conversas, fotos e metadados com a Evolution API...",
            });
          }

          const currentChatId = activeChatIdRef.current;
          const res = await fetch("/api/whatsapp/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activeChatId: currentChatId }),
          });
          const data = await res.json().catch(() => null);

          if (!res.ok || !data?.success) {
            const errMsg =
              data?.error || `Falha na sincronização (HTTP ${res.status || 500}).`;
            if (!silent) {
              setSyncFeedback({
                type: "error",
                message: errMsg,
              });
            }
            return;
          }

          if (Array.isArray(data.chats)) {
            const formatted: WhatsAppChat[] = data.chats.map((c: any, i: number) =>
              buildChatObject(c, i)
            );
            setChats((prev) => mergeStabilizedChats(prev, formatted));
          } else {
            await fetchChats();
          }

          if (Array.isArray(data.customLists)) {
            setCustomLists(data.customLists);
          }
          if (Array.isArray(data.labels)) {
            setWhatsappLabels(data.labels);
          }
          if (currentChatId && activeChatIdRef.current === currentChatId) {
            if (Array.isArray(data.activeMessages)) {
              setMessages((prev) => mergeStabilizedMessages(prev, data.activeMessages));
            } else {
              await fetchMessages(currentChatId, false);
            }
          }

          if (!silent) {
            const chatsTotal = typeof data.chatsCount === "number" ? data.chatsCount : 0;
            setSyncFeedback({
              type: "success",
              message: `Sincronizado (${chatsTotal} conversas via Evolution API; agenda nativa do celular não é exposta pela API).`,
            });
            syncFeedbackTimerRef.current = setTimeout(() => {
              setSyncFeedback((cur) => (cur?.type === "success" ? null : cur));
            }, 4500);
          }
        } catch (err: any) {
          console.error("Erro ao sincronizar WhatsApp:", err);
          if (!silent) {
            setSyncFeedback({
              type: "error",
              message:
                err?.message || "Erro de rede ao tentar sincronizar com a Evolution API.",
            });
          }
        } finally {
          if (!silent) setIsSyncing(false);
          syncInFlightRef.current = null;
        }
      })();

      syncInFlightRef.current = run;
      return run;
    },
    [buildChatObject, fetchChats, fetchMessages, mergeStabilizedChats, mergeStabilizedMessages]
  );

  // Execute Chat Action
  const executeChatAction = useCallback(
    async (chatId: string, action: string, payload?: any) => {
      try {
        const res = await fetch("/api/whatsapp/chat-action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chatId, action, payload }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.chats)) {
            setChats(data.chats.map((c: any, i: number) => buildChatObject(c, i)));
          } else {
            fetchChats();
          }
          if (Array.isArray(data.customLists)) {
            setCustomLists(data.customLists);
          }
          if (Array.isArray(data.labels)) {
            setWhatsappLabels(data.labels);
          }
          if (action === "clear" && activeChatId === chatId) {
            setMessages([]);
          }
          if (action === "delete" && activeChatId === chatId) {
            setMessages([]);
            setActiveChatId(null);
            setMobileView("list");
          }
        }
      } catch (err) {
        console.error("Erro ao executar ação:", err);
      } finally {
        if (action !== "assignList" && action !== "assignLabel" && action !== "createLabel") {
          setOpenMenuChatId(null);
          setMenuSource(null);
          setActiveSubmenu(null);
        }
      }
    },
    [activeChatId, buildChatObject, fetchChats]
  );

  const toggleChatSelection = useCallback((chatId: string) => {
    setSelectedChatIds((prev) =>
      prev.includes(chatId) ? prev.filter((id) => id !== chatId) : [...prev, chatId]
    );
  }, []);

  const handleBulkChatAction = useCallback(
    async (action: string, payload?: any) => {
      if (selectedChatIds.length === 0) return;
      if (action === "delete" || action === "block") {
        const ok = await confirm({
          title: "Tem certeza?",
          description:
            action === "delete"
              ? `Deseja apagar ${selectedChatIds.length} conversa(s) selecionada(s)? Isso também será espelhado no celular.`
              : `Deseja bloquear ${selectedChatIds.length} contato(s) selecionado(s)?`,
          confirmLabel: action === "delete" ? "Sim, apagar" : "Sim, bloquear",
        });
        if (!ok) return;
      }

      try {
        const res = await fetch("/api/whatsapp/chat-action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chatIds: selectedChatIds, action, payload }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.chats)) {
            setChats(data.chats.map((c: any, i: number) => buildChatObject(c, i)));
          } else {
            fetchChats();
          }
          if (Array.isArray(data.customLists)) {
            setCustomLists(data.customLists);
          }
          if (Array.isArray(data.labels)) {
            setWhatsappLabels(data.labels);
          }
          if (action === "delete" && activeChatId && selectedChatIds.includes(activeChatId)) {
            setMessages([]);
            setActiveChatId(null);
            setMobileView("list");
          }
        }
      } catch (err) {
        console.error("Erro na ação em massa:", err);
      }
      setSelectedChatIds([]);
      setSelectionMode(false);
      setBulkSubmenu(null);
    },
    [activeChatId, buildChatObject, confirm, fetchChats, selectedChatIds]
  );

  const handleBulkMoveStage = useCallback(
    (columnId: string) => {
      if (selectedChatIds.length === 0) return;
      const todayStr = new Date().toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "short",
      });
      let nextLeads = [...leadsData];
      for (const chatId of selectedChatIds) {
        const currentChat = chats.find((c) => c.id === chatId);
        if (!currentChat) continue;
        const existing = findLeadForChat(currentChat, nextLeads);
        const contactName = currentChat.name || chatId.split("@")[0];
        const contactPhone = currentChat.number || chatId.split("@")[0];

        if (existing) {
          nextLeads = nextLeads.map((l) =>
            l.id === existing.id
              ? {
                  ...l,
                  columnId,
                  whatsappChatId: chatId,
                  phone: l.phone || contactPhone,
                  updatedAt: todayStr,
                }
              : l
          );
        } else {
          nextLeads = [
            {
              id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: `Atendimento · ${contactName}`,
              clientName: contactName,
              value: 0,
              columnId,
              source: "WhatsApp",
              updatedAt: todayStr,
              whatsappChatId: chatId,
              phone: contactPhone,
            },
            ...nextLeads,
          ];
        }
      }
      persistLeads(nextLeads);
      setSelectedChatIds([]);
      setSelectionMode(false);
      setBulkSubmenu(null);
    },
    [chats, leadsData, persistLeads, selectedChatIds]
  );

  // Progressive window of visible messages (initially last 50 messages)
  const visibleMessages = useMemo(
    () => messages.slice(-visibleMsgLimit),
    [messages, visibleMsgLimit]
  );

  // Fetch contacts for "+ Nova Conversa" modal
  const fetchContacts = async () => {
    try {
      setLoadingContacts(true);
      const res = await fetch("/api/whatsapp/contacts");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setContacts(data);
        }
      }
    } catch (err) {
      console.error("Erro ao carregar contatos:", err);
    } finally {
      setLoadingContacts(false);
    }
  };

  const handleOpenNewChatModal = () => {
    setShowNewChatModal(true);
    setNewChatQuery("");
    fetchContacts();
  };

  // Resolve and open existing or new conversation via /api/whatsapp/resolve-chat
  const handleStartConversation = async (target: {
    id?: string;
    name?: string;
    number: string;
    avatar?: string | null;
    isGroup?: boolean;
  }) => {
    const queryValue = target.id || target.number.replace(/\D/g, "");
    if (!queryValue) return;

    try {
      setIsResolvingChat(true);
      let resolvedJid = target.id || "";
      let resolvedName = target.name || "";
      let resolvedNumber = target.number.replace(/\D/g, "");
      let resolvedAvatar = target.avatar || undefined;

      const res = await fetch("/api/whatsapp/resolve-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: queryValue, name: target.name }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.chatId) {
          resolvedJid = data.chatId;
          resolvedName = data.name || resolvedName || data.chatId.split("@")[0];
          resolvedNumber = data.number || resolvedNumber || data.chatId.split("@")[0];
          resolvedAvatar = data.avatar || resolvedAvatar;
        }
      }

      if (!resolvedJid) {
        const fullNum =
          resolvedNumber.length === 10 || resolvedNumber.length === 11
            ? `55${resolvedNumber}`
            : resolvedNumber;
        resolvedJid = `${fullNum}@s.whatsapp.net`;
      }

      const existing = chats.find((c) => c.id === resolvedJid);
      if (existing) {
        setActiveFilter(existing.archived ? "archived" : "all");
      } else {
        const newChat = buildChatObject(
          {
            id: resolvedJid,
            name: resolvedName || resolvedJid.split("@")[0],
            number: resolvedNumber || resolvedJid.split("@")[0],
            avatar: resolvedAvatar,
            lastMessage: "Conversa aberta",
            timestamp: "Agora",
            _ts: -1,
            unreadCount: 0,
            isGroup: !!target.isGroup || resolvedJid.endsWith("@g.us"),
          },
          chats.length
        );
        setChats((prev) => [newChat, ...prev]);
        setActiveFilter("all");
      }

      setActiveChatId(resolvedJid);
      setMobileView("chat");
      setShowNewChatModal(false);
      setNewChatQuery("");
      setSearchQuery("");
    } catch (err) {
      console.error("Erro ao resolver conversa:", err);
    } finally {
      setIsResolvingChat(false);
    }
  };

  const hasRequestedInitialQrRef = useRef(false);

  // Fetch dynamic real QR code via Baileys
  const fetchQrCode = useCallback(async (forceRefresh = false) => {
    try {
      if (forceRefresh || !qrCode) {
        setLoadingQr(true);
      }
      const res = await fetch("/api/whatsapp/qr");
      if (res.ok) {
        const data = await res.json();
        const qr = data.qr || data.qrCode;
        if (qr) {
          setQrCode(qr);
        }
        if (data.profile) {
          setProfile(data.profile);
        }
        if (data.rawStatus) {
          setRawStatus(data.rawStatus);
        } else if (data.status) {
          setRawStatus(data.status);
        }
        if (data.status === "connected") {
          setStatus("connected");
          setQrCode(null);
          fetchChats();
        } else {
          setStatus(data.status || "connecting");
          if (data.hasCachedChats) {
            fetchChats();
          }
        }
      }
    } catch (err) {
      console.error("Erro ao obter QR code real:", err);
    } finally {
      setLoadingQr(false);
      setLoadingStatus(false);
    }
  }, [fetchChats, qrCode]);

  // Initial QR / status check (runs only once on mount)
  useEffect(() => {
    if (hasRequestedInitialQrRef.current) return;
    hasRequestedInitialQrRef.current = true;
    fetchQrCode(true);
  }, [fetchQrCode]);

  const isSessionActive = status === "connected" || (chats.length > 0 && !qrCode);
  const isReconnecting =
    isSessionActive && (!isBrowserOnline || (rawStatus !== "connected" && status !== "connected"));

  // Auto-sync when PC internet comes back online
  useEffect(() => {
    setIsBrowserOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => {
      setIsBrowserOnline(true);
      handleForceSync(true);
      fetchChats();
    };
    const onOffline = () => {
      setIsBrowserOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [handleForceSync, fetchChats]);

  // Automatic lightweight background sync when page opens already connected
  useEffect(() => {
    if (isSessionActive && !hasInitialSyncedRef.current) {
      hasInitialSyncedRef.current = true;
      lastSyncTriggerAtRef.current = Date.now();
      handleForceSync(true);
    }
  }, [isSessionActive, handleForceSync]);

  // Open target conversation when redirected from Leads (?chatId=...&phone=...&name=...)
  useEffect(() => {
    if (isSessionActive && pendingOpenTargetRef.current) {
      const target = pendingOpenTargetRef.current;
      pendingOpenTargetRef.current = null;
      void handleStartConversation({
        id: target.jid,
        number: target.phone || (target.jid ? target.jid.split("@")[0] : ""),
        name: target.name,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSessionActive]);

  // Auto-sync when returning to the WhatsApp tab after > 2 minutes (recovers zombie sockets automatically)
  useEffect(() => {
    const checkVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      if (!isSessionActive) return;
      const now = Date.now();
      if (now - lastSyncTriggerAtRef.current > 120000) {
        lastSyncTriggerAtRef.current = now;
        handleForceSync(true);
      }
    };

    document.addEventListener("visibilitychange", checkVisibilityOrFocus);
    window.addEventListener("focus", checkVisibilityOrFocus);
    return () => {
      document.removeEventListener("visibilitychange", checkVisibilityOrFocus);
      window.removeEventListener("focus", checkVisibilityOrFocus);
    };
  }, [isSessionActive, handleForceSync]);

  // Real-time Server-Sent Events (SSE) stream
  useEffect(() => {
    const es = new EventSource("/api/whatsapp/events");
    sseRef.current = es;

    es.onmessage = (event) => {
      try {
        lastSseEventAtRef.current = Date.now();
        const { type, payload } = JSON.parse(event.data);
        if (type === "status" && payload) {
          if (payload.qr) setQrCode(payload.qr);
          if (payload.profile) setProfile(payload.profile);
          if (payload.rawStatus) setRawStatus(payload.rawStatus);
          else if (payload.status) setRawStatus(payload.status);
          if (payload.status === "connected") {
            setStatus("connected");
            setQrCode(null);
            fetchChats();
          } else if (payload.status) {
            setStatus(payload.status);
            if (!payload.qr || payload.hasCachedChats) {
              fetchChats();
            }
          }
        } else if (type === "message" && payload) {
          const { chatId, message } = payload;
          if (chatId && message && chatId === activeChatIdRef.current) {
            setMessages((prev) => {
              if (prev.some((m) => m.id === message.id)) return prev;
              const next = [...prev, message];
              return next.sort((a, b) => (a._ts || 0) - (b._ts || 0));
            });
          }
          fetchChats();
        } else if (type === "message_status" && payload) {
          const { chatId, messageId, status: newStatus } = payload;
          if (chatId === activeChatIdRef.current && messageId && newStatus) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, status: newStatus } : m))
            );
          }
        } else if (type === "message_deleted" && payload) {
          const { chatId, messageId, deletedScope, deletedAt } = payload;
          if (chatId && messageId && chatId === activeChatIdRef.current) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      deleted: true,
                      deletedScope: deletedScope || "unknown",
                      deletedAt: deletedAt || new Date().toISOString(),
                      text: "",
                      mediaUrl: null,
                      mediaType: null,
                      fileName: null,
                      contactCard: undefined,
                      replyTo: null,
                    }
                  : m
              )
            );
          }
          fetchChats();
        } else if (type === "presence" && payload) {
          const { chatId, presence } = payload;
          if (!chatId) return;
          const isGroupChat = chatId.endsWith("@g.us");

          if (presenceTimersRef.current[chatId]) {
            clearTimeout(presenceTimersRef.current[chatId]);
            delete presenceTimersRef.current[chatId];
          }

          if (isGroupChat) {
            if (presence === "composing" || presence === "recording") {
              setPresenceByChat((prev) => ({ ...prev, [chatId]: presence }));
              presenceTimersRef.current[chatId] = setTimeout(() => {
                setPresenceByChat((prev) => {
                  const next = { ...prev };
                  delete next[chatId];
                  return next;
                });
              }, 6000);
            } else {
              setPresenceByChat((prev) => {
                const next = { ...prev };
                delete next[chatId];
                return next;
              });
            }
            return;
          }

          if (presence === "unavailable") {
            setPresenceByChat((prev) => {
              const next = { ...prev };
              delete next[chatId];
              return next;
            });
            setChats((prev) =>
              prev.map((c) => (c.id === chatId ? { ...c, online: false } : c))
            );
            return;
          }

          setPresenceByChat((prev) => ({ ...prev, [chatId]: presence }));

          if (presence === "composing" || presence === "recording") {
            presenceTimersRef.current[chatId] = setTimeout(() => {
              setPresenceByChat((prev) => ({
                ...prev,
                [chatId]: prev[chatId] === presence ? "available" : prev[chatId],
              }));
              presenceTimersRef.current[chatId] = setTimeout(() => {
                setPresenceByChat((prev) => {
                  const next = { ...prev };
                  delete next[chatId];
                  return next;
                });
                setChats((prev) =>
                  prev.map((c) => (c.id === chatId ? { ...c, online: false } : c))
                );
              }, 39000);
            }, 6000);
          } else if (presence === "available") {
            presenceTimersRef.current[chatId] = setTimeout(() => {
              setPresenceByChat((prev) => {
                const next = { ...prev };
                delete next[chatId];
                return next;
              });
              setChats((prev) =>
                prev.map((c) => (c.id === chatId ? { ...c, online: false } : c))
              );
            }, 45000);
          }
        } else if (type === "history_sync") {
          if (activeChatIdRef.current) {
            skipNextBottomScrollRef.current = true;
            fetchMessages(activeChatIdRef.current, false);
          }
          fetchChats();
        } else if (type === "chats_update") {
          fetchChats();
        } else if (type === "ping") {
          // Heartbeat: mantém lastSseEventAtRef atualizado sem disparar fetchChats
        }
      } catch {}
    };

    const closeSse = () => {
      es.close();
      sseRef.current = null;
    };
    window.addEventListener("beforeunload", closeSse);

    return () => {
      window.removeEventListener("beforeunload", closeSse);
      closeSse();
    };
  }, [fetchChats, fetchMessages]);

  // Fetch older messages from WhatsApp server (POST /api/whatsapp/messages/history)
  const handleLoadOlderMessages = useCallback(async () => {
    if (!activeChatId) return;

    if (messages.length > visibleMsgLimit) {
      skipNextBottomScrollRef.current = true;
      setVisibleMsgLimit((prev) => prev + 50);
    }

    try {
      setLoadingOlderHistory(true);
      skipNextBottomScrollRef.current = true;
      const res = await fetch("/api/whatsapp/messages/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: activeChatId, count: 50 }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.messages)) {
          skipNextBottomScrollRef.current = true;
          setMessages(data.messages);
          setVisibleMsgLimit((prev) => Math.max(prev + 50, data.messages.length));
        }
      }
    } catch (err) {
      console.error("Erro ao puxar histórico antigo:", err);
    } finally {
      setLoadingOlderHistory(false);
    }
  }, [activeChatId, messages.length, visibleMsgLimit]);

  // Smooth scroll & flash highlight when clicking a reply quote inside a bubble
  const handleJumpToMessage = useCallback(
    (targetId?: string) => {
      if (!targetId) return;
      const idx = messages.findIndex((m) => m.id === targetId);
      if (idx >= 0 && messages.length - idx > visibleMsgLimit) {
        skipNextBottomScrollRef.current = true;
        setVisibleMsgLimit(messages.length - idx + 20);
      }
      setTimeout(() => {
        const el = document.getElementById(`msg-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          setHighlightedMsgId(targetId);
          setTimeout(() => {
            setHighlightedMsgId((cur) => (cur === targetId ? null : cur));
          }, 2000);
        }
      }, 60);
    },
    [messages, visibleMsgLimit]
  );

  // Poll status every 2.5s ONLY when not connected (auto-enters chat right after scanning QR)
  useEffect(() => {
    if (status === "connected") return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/whatsapp/status");
        if (res.ok) {
          const data = await res.json();
          const qr = data.qr || data.qrCode;
          if (qr && qr !== qrCode) {
            setQrCode(qr);
          }
          if (data.profile) {
            setProfile(data.profile);
          }
          if (data.status === "connected") {
            setStatus("connected");
            setQrCode(null);
            fetchChats();
          } else {
            setStatus(data.status || "connecting");
            if (data.hasCachedChats) {
              fetchChats();
            }
          }
        }
      } catch {}
    }, 2500);

    return () => clearInterval(interval);
  }, [status, qrCode, fetchChats]);

  // Load messages when user switches active chat (NÃO marca como lido automaticamente na abertura inicial sem clique)
  useEffect(() => {
    setVisibleMsgLimit(50);
    setReplyingTo(null);
    if (activeChatId && isSessionActive) {
      setMessages([]);
      fetchMessages(activeChatId, true);
    }
  }, [activeChatId, isSessionActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fallback leve somente se o stream SSE cair ou ficar sem heartbeat > 25s
  useEffect(() => {
    if (status !== "connected") return;

    const interval = setInterval(() => {
      const sseInactive = !sseRef.current || sseRef.current.readyState !== 1;
      const noRecentSse = Date.now() - lastSseEventAtRef.current > 25000;
      if (sseInactive || noRecentSse) {
        fetchChats();
        if (activeChatIdRef.current) {
          fetchMessages(activeChatIdRef.current, false);
        }
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [status, fetchChats, fetchMessages]);

  // Scroll to bottom ONLY when activeChatId changes, user sends a message, or user is already near bottom
  useEffect(() => {
    const chatChanged = prevChatIdRef.current !== activeChatId;
    const countIncreased = messages.length > prevMsgCountRef.current;

    if (chatChanged) {
      isNearBottomRef.current = true;
    }

    if (skipNextBottomScrollRef.current && !chatChanged) {
      skipNextBottomScrollRef.current = false;
      prevMsgCountRef.current = messages.length;
      return;
    }

    const lastMsg = messages[messages.length - 1];
    const shouldScrollOnNew =
      countIncreased && (isNearBottomRef.current || lastMsg?.sender === "me");

    if (chatChanged || shouldScrollOnNew) {
      messagesEndRef.current?.scrollIntoView({
        behavior: chatChanged ? "auto" : "smooth",
      });
    }

    prevChatIdRef.current = activeChatId;
    prevMsgCountRef.current = messages.length;
  }, [messages, activeChatId]);

  const activePresence = activeChatId ? presenceByChat[activeChatId] : undefined;

  // Disconnect session
  const handleDisconnect = () => {
    openConfirm({
      title: "Tem certeza?",
      message: "Deseja realmente desconectar a sessão do WhatsApp?",
      tone: "danger",
      onConfirm: async () => {
        try {
          setIsDisconnecting(true);
          await fetch("/api/whatsapp/disconnect", { method: "POST" });
          setStatus("disconnected");
          setProfile(null);
          setMessages([]);
          setChats([]);
          setActiveChatId(null);
          setLoadedMedia({});
          hasInitialSyncedRef.current = false;
          fetchQrCode(true);
        } catch (err) {
          console.error("Erro ao desconectar:", err);
        } finally {
          setIsDisconnecting(false);
        }
      },
    });
  };

  // Send message (called from isolated ChatInputFooter)
  const handleSendFromFooter = useCallback(
    async (
      textToSend: string,
      currentAttachment: AttachmentDraft | null,
      options?: { isInternalNote?: boolean }
    ) => {
      if (!activeChatId) return;

      const isInternalNote = Boolean(options?.isInternalNote && !currentAttachment);
      const currentReply = replyingTo;
      setReplyingTo(null);
      setIsSending(true);

      const tempId = `temp-${Date.now()}`;
      const nowSec = Math.floor(Date.now() / 1000);
      const activeChatObj = chats.find((c) => c.id === activeChatId);

      const optimisticMsg: WhatsAppMessage = {
        id: tempId,
        chatId: activeChatId,
        sender: "me",
        text: textToSend || (currentAttachment ? currentAttachment.name : ""),
        timestamp: new Date().toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        _ts: nowSec,
        status: isInternalNote ? "sent" : "pending",
        messageKind: isInternalNote ? "internal_note" : "whatsapp",
        isInternalNote,
        replyTo: currentReply
          ? {
              id: currentReply.id,
              text: currentReply.text,
              senderName:
                currentReply.sender === "me"
                  ? "Você"
                  : activeChatObj?.name || activeChatId.split("@")[0],
            }
          : null,
        mediaType:
          currentAttachment?.type === "image"
            ? "image"
            : currentAttachment?.type === "audio"
            ? "audio_ptt"
            : currentAttachment
            ? "document"
            : null,
        fileName: currentAttachment?.name || null,
        attachment: currentAttachment
          ? {
              type: currentAttachment.type,
              name: currentAttachment.name,
              size: currentAttachment.size,
            }
          : undefined,
      };

      if (currentAttachment?.base64) {
        setLoadedMedia((prev) => ({ ...prev, [tempId]: currentAttachment.base64 }));
      }

      setMessages((prev) => [...prev, optimisticMsg]);

      try {
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: activeChatId,
            text: textToSend,
            clientTempId: tempId,
            messageKind: isInternalNote ? "internal_note" : "whatsapp",
            isInternalNote,
            attachmentBase64: currentAttachment?.base64,
            attachmentName: currentAttachment?.name,
            mimeType: currentAttachment?.mimeType,
            quotedMessageId: currentReply?.id,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok || data.success === false) {
          const errMsg = data.error || "Falha ao enviar mensagem pelo WhatsApp.";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId ? { ...m, status: "failed", errorText: errMsg } : m
            )
          );
          alert(`Erro ao enviar mensagem: ${errMsg}`);
          return;
        }

        if (data.message) {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === data.message.id);
            if (exists) {
              return prev.filter((m) => m.id !== tempId);
            }
            return prev.map((m) => (m.id === tempId ? data.message : m));
          });
        }

        if (data.chatId && data.chatId !== activeChatId) {
          setActiveChatId(data.chatId);
        }
        fetchChats();
      } catch (err: any) {
        console.error("Erro ao enviar mensagem:", err);
        const errMsg = err?.message || "Erro de rede ao enviar mensagem.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempId ? { ...m, status: "failed", errorText: errMsg } : m
          )
        );
        alert(`Erro ao enviar mensagem: ${errMsg}`);
      } finally {
        setIsSending(false);
      }
    },
    [activeChatId, chats, fetchChats, replyingTo]
  );

  // Safe retry for failed messages (reuses clientTempId so no duplicate is created)
  const handleRetryMessage = useCallback(
    async (failedMsg: WhatsAppMessage) => {
      const targetChatId = failedMsg.chatId || activeChatId;
      if (!targetChatId || !failedMsg.text) return;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id ? { ...m, status: "pending", errorText: undefined } : m
        )
      );

      try {
        const res = await fetch("/api/whatsapp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: targetChatId,
            text: failedMsg.text,
            clientTempId: failedMsg.id,
            messageKind: failedMsg.messageKind || "whatsapp",
            isInternalNote: Boolean(failedMsg.isInternalNote),
            quotedMessageId: failedMsg.replyTo?.id,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
          const errMsg = data.error || "Falha ao reenviar mensagem.";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === failedMsg.id ? { ...m, status: "failed", errorText: errMsg } : m
            )
          );
          return;
        }
        if (data.message) {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === data.message.id);
            if (exists) return prev.filter((m) => m.id !== failedMsg.id);
            return prev.map((m) => (m.id === failedMsg.id ? data.message : m));
          });
        }
        fetchChats();
      } catch (err: any) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === failedMsg.id
              ? { ...m, status: "failed", errorText: err?.message || "Erro de rede ao reenviar." }
              : m
          )
        );
      }
    },
    [activeChatId, fetchChats]
  );

  useEffect(() => {
    setScheduleFeedback(null);
    setShowScheduleForm(false);
    setScheduleTitle("");
  }, [activeChatId]);

  const handleAssignOwner = useCallback(
    async (nextOwnerName: string) => {
      if (!activeChatId) return;
      const trimmed = nextOwnerName.trim();
      setSavingOwner(true);
      try {
        await executeChatAction(activeChatId, "assignOwner", {
          ownerId: trimmed || null,
          ownerName: trimmed || null,
        });
        const now = new Date();
        const ts = Math.floor(now.getTime() / 1000);
        const sysMsg: WhatsAppMessage = {
          id: `sys-local-${Date.now()}`,
          chatId: activeChatId,
          sender: "me",
          text: trimmed
            ? `Responsável alterado para ${trimmed}`
            : "Responsável removido da conversa",
          timestamp: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
          _ts: ts,
          status: "sent",
          messageKind: "system",
        };
        setMessages((prev) => [...prev, sysMsg]);
        setOwnerDraft("");
      } finally {
        setSavingOwner(false);
      }
    },
    [activeChatId, executeChatAction]
  );

  const handleCreateChatAppointment = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!activeChatId || !scheduleDate || !scheduleTime) return;
      const currentChat = chats.find((c) => c.id === activeChatId);
      const clientName = currentChat?.name || activeChatId.split("@")[0];
      const title = scheduleTitle.trim() || `Atendimento · ${clientName}`;
      const startIso = new Date(`${scheduleDate}T${scheduleTime}:00`).toISOString();
      const endIso = new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString();

      setScheduleSaving(true);
      setScheduleFeedback(null);
      try {
        const res = await fetch("/api/calendar/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            description: `Agendado via WhatsApp (${currentChat?.number || activeChatId})`,
            start_at: startIso,
            end_at: endIso,
            kind: "appointment",
            status: "scheduled",
            client_name: clientName,
            category: "Reunião",
            lead_id: activeChatLead?.id || null,
          }),
        });
        if (!res.ok) {
          const raw = localStorage.getItem("@sumios:calendar-events-v2");
          const list = raw ? JSON.parse(raw) : [];
          list.push({
            id: `ev-${Date.now()}`,
            title,
            clientName,
            type: "meeting",
            date: scheduleDate,
            time: scheduleTime,
            start_at: startIso,
            end_at: endIso,
            kind: "appointment",
            status: "scheduled",
            lead_id: activeChatLead?.id || null,
          });
          localStorage.setItem("@sumios:calendar-events-v2", JSON.stringify(list));
        }
        setScheduleFeedback(`Agendado para ${scheduleDate.split("-").reverse().join("/")} às ${scheduleTime}`);
        setShowScheduleForm(false);
        setScheduleTitle("");
      } catch {
        setScheduleFeedback("Não foi possível salvar o agendamento.");
      } finally {
        setScheduleSaving(false);
      }
    },
    [activeChatId, activeChatLead, chats, scheduleDate, scheduleTime, scheduleTitle]
  );

  const [indexedSearchChatIds, setIndexedSearchChatIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setIndexedSearchChatIds(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/whatsapp/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        const ids = new Set<string>();
        if (Array.isArray(data.conversations)) {
          for (const c of data.conversations) {
            if (c?.id) ids.add(c.id);
          }
        }
        if (Array.isArray(data.messages)) {
          for (const m of data.messages) {
            if (m?.chatId) ids.add(m.chatId);
          }
        }
        setIndexedSearchChatIds(ids);
      } catch {}
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Counters for filter tabs
  const counts = useMemo(() => {
    const unarchived = chats.filter((c) => !c.archived);
    const totalUnreadSum = unarchived.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
    return {
      all: unarchived.length,
      unread: unarchived.filter((c) => c.unreadCount > 0).length,
      totalUnreadSum,
      favorites: unarchived.filter((c) => c.isFavorite).length,
      archived: chats.filter((c) => c.archived).length,
    };
  }, [chats]);

  const cleanSearchDigits = useMemo(
    () => searchQuery.replace(/\D/g, ""),
    [searchQuery]
  );

  // Filter chats by active tab & search query (including 9th digit tolerance!)
  const filteredChats = useMemo(() => {
    let base = chats;
    if (activeFilter === "all") {
      base = chats.filter((c) => !c.archived);
    } else if (activeFilter === "unread") {
      base = chats.filter((c) => !c.archived && c.unreadCount > 0);
    } else if (activeFilter === "favorites") {
      base = chats.filter((c) => !c.archived && c.isFavorite);
    } else if (activeFilter === "archived") {
      base = chats.filter((c) => c.archived === true);
    } else if (activeFilter.startsWith("list:")) {
      const listName = activeFilter.slice(5);
      base = chats.filter((c) => !c.archived && c.lists?.includes(listName));
    } else if (activeFilter.startsWith("label:")) {
      const labelId = activeFilter.slice(6);
      base = chats.filter((c) => !c.archived && c.labels?.includes(labelId));
    } else if (activeFilter.startsWith("stage:")) {
      const stageId = activeFilter.slice(6);
      base = chats.filter((c) => {
        if (c.archived) return false;
        const lead = findLeadForChat(c, leadsData);
        return lead?.columnId === stageId;
      });
    }

    const q = searchQuery.toLowerCase().trim();
    const result = !q
      ? [...base]
      : base.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.lastMessage.toLowerCase().includes(q) ||
            (cleanSearchDigits.length >= 3 && matchesPhoneSearch(c.number, cleanSearchDigits)) ||
            (indexedSearchChatIds ? indexedSearchChatIds.has(c.id) : false)
        );

    return result.sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      if (a._ts === -1 && b._ts !== -1) return -1;
      if (b._ts === -1 && a._ts !== -1) return 1;
      const tsDiff = (b._ts || 0) - (a._ts || 0);
      if (tsDiff !== 0) return tsDiff;
      return a.id.localeCompare(b.id);
    });
  }, [chats, activeFilter, searchQuery, cleanSearchDigits, indexedSearchChatIds, leadsData]);

  // Quick carousel contacts (top recent/favorites for mobile Dribbble header)
  const quickCarouselChats = useMemo(() => {
    const unarchived = chats.filter((c) => !c.archived);
    const favs = unarchived.filter((c) => c.isFavorite || c.pinned);
    const rest = unarchived.filter((c) => !c.isFavorite && !c.pinned);
    return [...favs, ...rest].slice(0, 12);
  }, [chats]);

  // Pinned or Favorite chats for the mobile 2-column visual cards section
  const pinnedOrFavChats = useMemo(() => {
    return chats
      .filter((c) => !c.archived && (c.pinned || c.isFavorite))
      .slice(0, 4);
  }, [chats]);

  // Filter contacts inside "+ Nova Conversa" modal
  const cleanTypedNumber = useMemo(
    () => newChatQuery.replace(/\D/g, ""),
    [newChatQuery]
  );

  const filteredContacts = useMemo(() => {
    const q = newChatQuery.toLowerCase().trim();
    const list = contacts.filter(
      (c) =>
        c.id.endsWith("@s.whatsapp.net") ||
        c.id.endsWith("@g.us") ||
        c.id.endsWith("@lid")
    );
    if (!q) return list.slice(0, 60);
    return list
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (cleanTypedNumber.length >= 3 && matchesPhoneSearch(c.number, cleanTypedNumber))
      )
      .slice(0, 60);
  }, [contacts, newChatQuery, cleanTypedNumber]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  // Real media statistics & photo thumbnails for the Right "Info do Contato / Grupo" panel
  const mediaStats = useMemo(() => {
    const photos = messages.filter(
      (m) => m.mediaType === "image" && m.id && !m.id.startsWith("temp-")
    );
    const videos = messages.filter((m) => m.mediaType === "video");
    const audios = messages.filter(
      (m) => m.mediaType === "audio" || m.mediaType === "audio_ptt"
    );
    const docs = messages.filter((m) => m.mediaType === "document");

    return {
      photosCount: photos.length,
      recentPhotos: photos.slice(-4).reverse(),
      videosCount: videos.length,
      audiosCount: audios.length,
      docsCount: docs.length,
    };
  }, [messages]);

  const handleSelectChat = useCallback(
    (chatId: string) => {
      setActiveChatId(chatId);
      setMobileView("chat");
      const target = chatsRef.current.find((c) => c.id === chatId);
      if (target && target.unreadCount > 0) {
        const nowSec = Math.max(Math.floor(Date.now() / 1000), target._ts || 0);
        locallyReadAtRef.current[chatId] = nowSec;
        // Remoção otimista imediata da bolinha de não lida (0ms)
        setChats((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c))
        );
        void executeChatAction(chatId, "markRead");
      }
    },
    [executeChatAction]
  );

  const handleOpenListMenu = useCallback(
    (chatId: string) => {
      setOpenMenuChatId((prev) => {
        if (prev === chatId && menuSource === "list") {
          setMenuSource(null);
          return null;
        }
        setMenuSource("list");
        setActiveSubmenu(null);
        return chatId;
      });
    },
    [menuSource]
  );

  const handleCancelReply = useCallback(() => setReplyingTo(null), []);

  // Render the dropdown action menu for a target chat (Light mode clean dropdown)
  const renderChatActionsMenu = useCallback(
    (chat: WhatsAppChat, positionClass: string) => (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute ${positionClass} w-60 bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl py-1.5 z-50 text-xs text-[#18181b] select-none`}
      >
        {/* 1. Marcar como lida / não lida */}
        <button
          type="button"
          onClick={() =>
            executeChatAction(chat.id, chat.unreadCount > 0 ? "markRead" : "markUnread")
          }
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer font-medium"
        >
          {chat.unreadCount > 0 ? (
            <>
              <MailOpen className="w-3.5 h-3.5 text-[#16a34a]" />
              <span>Marcar como lida</span>
            </>
          ) : (
            <>
              <Mail className="w-3.5 h-3.5 text-[#6c63ff]" />
              <span>Marcar como não lida</span>
            </>
          )}
        </button>

        {/* 2. Arquivar / Desarquivar */}
        <button
          type="button"
          onClick={() =>
            executeChatAction(chat.id, chat.archived ? "unarchive" : "archive")
          }
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer font-medium"
        >
          {chat.archived ? (
            <>
              <ArchiveRestore className="w-3.5 h-3.5 text-amber-500" />
              <span>Desarquivar conversa</span>
            </>
          ) : (
            <>
              <Archive className="w-3.5 h-3.5 text-[#64748b]" />
              <span>Arquivar conversa</span>
            </>
          )}
        </button>

        {/* 3. Favoritar / Desfavoritar */}
        <button
          type="button"
          onClick={() => executeChatAction(chat.id, "toggleFavorite")}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer font-medium"
        >
          <Star
            className={`w-3.5 h-3.5 ${
              chat.isFavorite ? "text-amber-400 fill-amber-400" : "text-[#64748b]"
            }`}
          />
          <span>
            {chat.isFavorite ? "Remover dos Favoritos" : "Adicionar aos Favoritos"}
          </span>
        </button>

        {/* 4. Silenciar notificações (Submenu) */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              chat.muted
                ? executeChatAction(chat.id, "unmute")
                : setActiveSubmenu(activeSubmenu === "mute" ? null : "mute")
            }
            className="w-full flex items-center justify-between px-3.5 py-2 hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer font-medium"
          >
            <div className="flex items-center gap-2.5">
              {chat.muted ? (
                <>
                  <Bell className="w-3.5 h-3.5 text-[#16a34a]" />
                  <span>Reativar notificações</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 text-[#64748b]" />
                  <span>Silenciar notificações</span>
                </>
              )}
            </div>
            {!chat.muted && <ChevronRight className="w-3.5 h-3.5 text-[#94a3b8]" />}
          </button>

          {activeSubmenu === "mute" && !chat.muted && (
            <div className="mx-2 my-1 p-1.5 rounded-xl bg-[#f8f9fc] border border-[#eef0f6] space-y-0.5">
              <button
                type="button"
                onClick={() =>
                  executeChatAction(chat.id, "mute", { durationMs: 8 * 60 * 60 * 1000 })
                }
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[#f1effe] text-left text-[11px] font-medium"
              >
                8 horas
              </button>
              <button
                type="button"
                onClick={() =>
                  executeChatAction(chat.id, "mute", {
                    durationMs: 7 * 24 * 60 * 60 * 1000,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[#f1effe] text-left text-[11px] font-medium"
              >
                1 semana
              </button>
              <button
                type="button"
                onClick={() =>
                  executeChatAction(chat.id, "mute", {
                    durationMs: 10 * 365 * 24 * 60 * 60 * 1000,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[#f1effe] text-left text-[11px] font-medium"
              >
                Sempre
              </button>
            </div>
          )}
        </div>

        {/* 5. Etiquetas do WhatsApp (Submenu) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setActiveSubmenu(activeSubmenu === "lists" ? null : "lists")}
            className="w-full flex items-center justify-between px-3.5 py-2 hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer font-medium"
          >
            <div className="flex items-center gap-2.5">
              <Tag className="w-3.5 h-3.5 text-[#6c63ff]" />
              <span>Etiquetas</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[#94a3b8]" />
          </button>

          {activeSubmenu === "lists" && (
            <div className="mx-2 my-1 p-2 rounded-xl bg-[#f8f9fc] border border-[#eef0f6] space-y-1 max-h-56 overflow-y-auto">
              {whatsappLabels.map((lbl) => {
                const hasLabel = chat.labels?.includes(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() =>
                      executeChatAction(chat.id, "assignLabel", { labelId: lbl.id })
                    }
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                      hasLabel
                        ? "bg-[#f1effe] text-[#6c63ff]"
                        : "hover:bg-[#f1effe] text-[#18181b]"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: lbl.color }}
                      />
                      <span className="truncate">{lbl.name}</span>
                    </span>
                    {hasLabel && <Check className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />}
                  </button>
                );
              })}
              <div className="flex items-center gap-1 pt-1.5 border-t border-[#e2e8f0]">
                <input
                  type="text"
                  placeholder="Nova etiqueta..."
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  className="flex-1 min-w-0 bg-white border border-[#e2e8f0] rounded-full px-2.5 py-1 text-[11px] text-[#18181b] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newListName.trim()) return;
                    executeChatAction(chat.id, "createLabel", {
                      name: newListName.trim(),
                      color: newLabelColor,
                    });
                    setNewListName("");
                  }}
                  className="px-2.5 py-1 rounded-full bg-[#6c63ff] text-white font-bold text-[10px] shrink-0 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="my-1 border-t border-[#eef0f6]" />

        {/* 6. Limpar conversa */}
        <button
          type="button"
          onClick={() =>
            openConfirm({
              title: "Tem certeza?",
              message: `Deseja limpar todas as mensagens da conversa com ${chat.name}?`,
              tone: "danger",
              onConfirm: () => executeChatAction(chat.id, "clear"),
            })
          }
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-[#f8f9fc] text-left text-[#475569] transition-colors cursor-pointer font-medium"
        >
          <Eraser className="w-3.5 h-3.5 text-[#64748b]" />
          <span>Limpar conversa</span>
        </button>

        {/* 7. Apagar conversa */}
        <button
          type="button"
          onClick={() =>
            openConfirm({
              title: "Tem certeza?",
              message: `Deseja apagar a conversa com ${chat.name}?`,
              tone: "danger",
              onConfirm: () => executeChatAction(chat.id, "delete"),
            })
          }
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-red-50 text-left text-red-600 transition-colors cursor-pointer font-medium"
        >
          <Trash2 className="w-3.5 h-3.5 text-red-500" />
          <span>Apagar conversa</span>
        </button>

        {/* 8. Bloquear / Desbloquear contato */}
        {!chat.isGroup && (
          <button
            type="button"
            onClick={() => {
              const act = chat.isBlocked ? "unblock" : "block";
              openConfirm({
                title: "Tem certeza?",
                message: chat.isBlocked
                  ? `Deseja desbloquear ${chat.name}?`
                  : `Deseja bloquear o contato ${chat.name}?`,
                tone: chat.isBlocked ? "primary" : "danger",
                onConfirm: () => executeChatAction(chat.id, act),
              });
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-red-50 text-left text-red-600 font-semibold transition-colors cursor-pointer"
          >
            <Ban className="w-3.5 h-3.5 text-red-500" />
            <span>{chat.isBlocked ? "Desbloquear contato" : "Bloquear contato"}</span>
          </button>
        )}
      </div>
    ),
    [activeSubmenu, customLists, executeChatAction, newListName]
  );

  // Render "+ Nova Conversa" Popover/Modal content (Light Mode)
  const renderNewChatPopover = () =>
    showNewChatModal && (
      <div className="mx-3 mt-1 mb-2 p-3.5 rounded-[22px] bg-white border border-[#e2defc] shadow-xl space-y-3 z-30">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#18181b] flex items-center gap-1.5">
            <UserPlus className="w-3.5 h-3.5 text-[#6c63ff]" />
            <span>Nova Conversa</span>
          </span>
          <button
            type="button"
            onClick={() => setShowNewChatModal(false)}
            className="w-6 h-6 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8b89a6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Digite um número (ex: 66999235004) ou nome..."
            value={newChatQuery}
            onChange={(e) => setNewChatQuery(e.target.value)}
            autoFocus
            className="w-full bg-[#f1effe] border border-transparent focus:border-[#6c63ff] rounded-2xl pl-8 pr-3 py-2 text-xs text-[#1f2029] placeholder-[#8b89a6] outline-none"
          />
        </div>

        {cleanTypedNumber.length >= 8 && (
          <button
            type="button"
            disabled={isResolvingChat}
            onClick={() =>
              handleStartConversation({
                number: cleanTypedNumber,
                name: `+${
                  cleanTypedNumber.length <= 11
                    ? `55${cleanTypedNumber}`
                    : cleanTypedNumber
                }`,
              })
            }
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#f1effe] hover:bg-[#e5e0fe] border border-[#6c63ff]/30 text-xs text-[#1e1b4b] transition-colors cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center gap-2 truncate">
              {isResolvingChat ? (
                <Loader2 className="w-3.5 h-3.5 text-[#6c63ff] animate-spin shrink-0" />
              ) : (
                <Phone className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
              )}
              <span className="font-semibold truncate">
                {isResolvingChat
                  ? "Localizando conversa..."
                  : `Abrir conversa com +${cleanTypedNumber}`}
              </span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#6c63ff] text-white">
              Abrir
            </span>
          </button>
        )}

        <div className="max-h-48 overflow-y-auto space-y-1 pr-1 no-scrollbar">
          {loadingContacts ? (
            <div className="py-4 text-center text-xs text-[#64748b] flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6c63ff]" />
              <span>Carregando agenda...</span>
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-[#64748b]">
              {cleanTypedNumber.length >= 8
                ? "Clique acima para localizar ou abrir conversa com o número."
                : "Digite um nome da agenda ou número com DDD."}
            </div>
          ) : (
            filteredContacts.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => handleStartConversation(ct)}
                className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-[#f8f9fc] text-left transition-colors cursor-pointer"
              >
                {ct.avatar ? (
                  <img
                    src={ct.avatar}
                    alt={ct.name}
                    loading="lazy"
                    decoding="async"
                    className="w-8 h-8 rounded-[10px] object-cover shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-[10px] bg-[#ece8fd] text-[#4c1d95] font-bold text-[10px] flex items-center justify-center shrink-0">
                    {ct.isGroup ? (
                      <Users className="w-3.5 h-3.5" />
                    ) : (
                      ct.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#18181b] truncate">{ct.name}</p>
                  <p className="text-[10px] text-[#64748b] truncate">{ct.number}</p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    );

  return (
    <div className="h-dvh w-screen overflow-hidden flex bg-[#f8f9fc] text-[#18181b] select-none">
      {/* ---------------------------------------------------- */}
      {/* 1. ESTADO DESCONECTADO (LAYOUT 2 COLUNAS SUMIOS)      */}
      {/* ---------------------------------------------------- */}
      {!loadingStatus && !isSessionActive && (
        <div className="min-h-dvh w-full flex items-center justify-center p-4 sm:p-8 bg-[#f8f9fc]">
          <div className="w-full max-w-[780px] bg-white border border-[#eef0f6] rounded-[28px] p-7 sm:p-10">
            {/* Voltar */}
            <div className="mb-4">
              <Link
                href="/estudio"
                title="Voltar ao SumiOS"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-[#f4f5f9] text-[#475569] hover:text-[#18181b] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              {/* Coluna Esquerda: Título + Passos conectados + Ajuda */}
              <div className="md:col-span-6 space-y-6">
                <h2 className="text-2xl sm:text-[26px] font-extrabold text-[#18181b] tracking-tight">
                  Acessar o WhatsApp
                </h2>

                <div className="relative space-y-5 pl-0">
                  {/* Linha vertical conectando os passos */}
                  <span
                    className="absolute left-3 top-3 bottom-3 w-px bg-[#e2e8f0]"
                    aria-hidden="true"
                  />

                  <div className="relative flex items-start gap-3.5">
                    <span className="relative z-10 w-6 h-6 rounded-full bg-[#5b4bff] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <p className="text-xs sm:text-[13.5px] text-[#475569] leading-relaxed pt-0.5">
                      Use a câmera do seu celular ou abra o{" "}
                      <strong className="text-[#18181b]">WhatsApp</strong> no aparelho.
                    </p>
                  </div>

                  <div className="relative flex items-start gap-3.5">
                    <span className="relative z-10 w-6 h-6 rounded-full bg-[#5b4bff] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <p className="text-xs sm:text-[13.5px] text-[#475569] leading-relaxed pt-0.5">
                      Toque em <strong className="text-[#18181b]">Configurações</strong> ou{" "}
                      <strong className="text-[#18181b]">Menu</strong> e selecione{" "}
                      <strong className="text-[#18181b]">Aparelhos conectados</strong>.
                    </p>
                  </div>

                  <div className="relative flex items-start gap-3.5">
                    <span className="relative z-10 w-6 h-6 rounded-full bg-[#5b4bff] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      3
                    </span>
                    <p className="text-xs sm:text-[13.5px] text-[#475569] leading-relaxed pt-0.5">
                      Escaneie o QR code ao lado para conectar sua conta ao{" "}
                      <strong className="text-[#18181b]">SumiOS</strong>.
                    </p>
                  </div>
                </div>

                <div>
                  <Link
                    href="/ajuda"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#5b4bff] hover:underline"
                  >
                    <span>Precisa de ajuda?</span>
                    <ArrowLeft className="w-3.5 h-3.5 rotate-[135deg]" />
                  </Link>
                </div>
              </div>

              {/* Coluna Direita: QR Code + Ação de Gerar Novo */}
              <div className="md:col-span-6 flex flex-col items-center md:items-end">
                <div className="w-[236px] h-[236px] sm:w-[252px] sm:h-[252px] bg-white border-2 border-[#eef0f6] rounded-[20px] p-3 flex items-center justify-center overflow-hidden">
                  {loadingQr ? (
                    <div className="flex flex-col items-center justify-center gap-2 text-[#5b4bff]">
                      <Loader2 className="w-7 h-7 animate-spin" />
                      <span className="text-xs font-semibold text-[#64748b]">
                        Gerando QR Code...
                      </span>
                    </div>
                  ) : qrCode ? (
                    <img
                      src={qrCode}
                      alt="QR Code WhatsApp Oficial"
                      className="w-full h-full object-contain contrast-150 grayscale"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 text-[#64748b]">
                      <Loader2 className="w-6 h-6 animate-spin text-[#5b4bff]" />
                      <span className="text-xs font-semibold text-center">
                        Aguardando QR Code...
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => fetchQrCode(true)}
                  disabled={loadingQr}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#5b4bff] hover:text-[#4338ca] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingQr ? "animate-spin" : ""}`} />
                  <span>{loadingQr ? "Atualizando QR Code..." : "Gerar novo QR Code"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 2. ESTADO CONECTADO (TELA CHEIA MODO CLARO DRIBBBLE) */}
      {/* ---------------------------------------------------- */}
      {isSessionActive && (
        <div className="h-dvh w-screen overflow-hidden flex bg-[#f8f9fc]">
          {/* ==================================================== */}
          {/* A. RAIL VERTICAL ESCURA (#1e1f26 — IGUAL À REF)      */}
          {/* ==================================================== */}
          <aside className="hidden lg:flex w-[80px] shrink-0 bg-[#1e1f26] text-white flex-col items-center justify-between py-5 z-20">
            <div className="flex flex-col items-center gap-3 w-full px-2">
              {/* Botão / Logo Voltar ao SumiOS */}
              <Link
                href="/estudio"
                title="Voltar ao SumiOS (/estudio)"
                className="group w-full py-2 rounded-2xl bg-white/[0.06] hover:bg-[#6c63ff] text-white flex flex-col items-center justify-center gap-1 transition-all shadow-sm mb-2"
              >
                <div className="flex items-center gap-0.5">
                  <ArrowLeft className="w-3.5 h-3.5 opacity-80 group-hover:-translate-x-0.5 transition-transform" />
                  <InfinityIcon className="w-5 h-5" strokeWidth={2.3} />
                </div>
                <span className="text-[9.5px] font-extrabold tracking-tight">
                  SumiOS
                </span>
              </Link>

              {/* 1. Todas (All chats) */}
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeFilter === "all"
                    ? "bg-white/[0.12] text-white shadow-sm"
                    : "text-[#9ca3af] hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span className="text-[10px] font-semibold">Todas</span>
                {counts.totalUnreadSum > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff6b3d] text-white font-extrabold text-[9.5px] flex items-center justify-center shadow">
                    {counts.totalUnreadSum > 99 ? "99+" : counts.totalUnreadSum}
                  </span>
                )}
              </button>

              {/* 2. Não lidas */}
              <button
                type="button"
                onClick={() => setActiveFilter("unread")}
                className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeFilter === "unread"
                    ? "bg-white/[0.12] text-white shadow-sm"
                    : "text-[#9ca3af] hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <Inbox className="w-4 h-4" />
                <span className="text-[10px] font-semibold">Não lidas</span>
                {counts.unread > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff6b3d] text-white font-extrabold text-[9.5px] flex items-center justify-center shadow">
                    {counts.unread}
                  </span>
                )}
              </button>

              {/* 3. Favoritos */}
              <button
                type="button"
                onClick={() => setActiveFilter("favorites")}
                className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeFilter === "favorites"
                    ? "bg-white/[0.12] text-white shadow-sm"
                    : "text-[#9ca3af] hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <Star className="w-4 h-4" />
                <span className="text-[10px] font-semibold">Favoritos</span>
                {counts.favorites > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#ff6b3d] text-white font-extrabold text-[9px] flex items-center justify-center">
                    {counts.favorites}
                  </span>
                )}
              </button>

              {/* 4. Etiquetas / Fases do Funil (Popover) */}
              <div className="relative w-full">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    loadLeadsFromStorage();
                    setShowRailListsPopover((prev) => !prev);
                  }}
                  className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    activeFilter.startsWith("stage:") ||
                    activeFilter.startsWith("list:") ||
                    activeFilter.startsWith("label:")
                      ? "bg-white/[0.12] text-white shadow-sm"
                      : "text-[#9ca3af] hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  <Tag className="w-4 h-4" />
                  <span className="text-[10px] font-semibold truncate max-w-[64px]">
                    {activeFilter.startsWith("stage:")
                      ? leadsColumns.find((c) => c.id === activeFilter.slice(6))?.title || "Funil"
                      : activeFilter.startsWith("label:")
                      ? whatsappLabels.find((l) => l.id === activeFilter.slice(6))?.name || "Etiqueta"
                      : activeFilter.startsWith("list:")
                      ? activeFilter.slice(5)
                      : "Etiquetas"}
                  </span>
                </button>

                {showRailListsPopover && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-20 top-0 w-64 bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl p-2.5 z-50 space-y-1.5 text-[#18181b] max-h-[80dvh] overflow-y-auto"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748b] px-2 py-1">
                      Etiquetas do WhatsApp
                    </p>
                    {whatsappLabels.length === 0 ? (
                      <p className="text-[11px] text-[#94a3b8] px-2 py-1">
                        Nenhuma etiqueta encontrada. Crie abaixo:
                      </p>
                    ) : (
                      whatsappLabels.map((lbl) => {
                        const key: ChatFilterTab = `label:${lbl.id}`;
                        const isSel = activeFilter === key;
                        const lblCount = chats.filter(
                          (c) => !c.archived && c.labels?.includes(lbl.id)
                        ).length;
                        return (
                          <button
                            key={lbl.id}
                            type="button"
                            onClick={() => {
                              setActiveFilter(isSel ? "all" : key);
                              setShowRailListsPopover(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                              isSel
                                ? "bg-[#6c63ff] text-white"
                                : "text-[#18181b] hover:bg-[#f1effe]"
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: isSel ? "#ffffff" : lbl.color }}
                              />
                              <span className="truncate">{lbl.name}</span>
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {lblCount > 0 && (
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                    isSel
                                      ? "bg-white/20 text-white"
                                      : "bg-[#f1f5f9] text-[#64748b]"
                                  }`}
                                >
                                  {lblCount}
                                </span>
                              )}
                              {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </span>
                          </button>
                        );
                      })
                    )}

                    {/* Criar nova etiqueta com nome e cor */}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newLabelName.trim()) return;
                        await executeChatAction("", "createLabel", {
                          name: newLabelName.trim(),
                          color: newLabelColor,
                        });
                        setNewLabelName("");
                      }}
                      className="pt-2 mt-1 border-t border-[#eef0f6] space-y-2 px-1"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newLabelName}
                          onChange={(e) => setNewLabelName(e.target.value)}
                          placeholder="Nova etiqueta..."
                          className="flex-1 min-w-0 bg-[#f8f9fc] border border-[#eef0f6] focus:border-[#6c63ff] rounded-full px-3 py-1.5 text-xs text-[#18181b] outline-none"
                        />
                        <input
                          type="color"
                          value={newLabelColor}
                          onChange={(e) => setNewLabelColor(e.target.value)}
                          title="Cor da etiqueta"
                          className="w-7 h-7 rounded-full border border-[#eef0f6] cursor-pointer p-0 bg-transparent shrink-0"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-1.5 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-[11px] font-bold cursor-pointer"
                      >
                        + Criar etiqueta
                      </button>
                    </form>

                    <div className="pt-2 border-t border-[#eef0f6]">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748b] px-2 py-1">
                        Fases do Funil
                      </p>
                    </div>
                    {leadsColumns.map((col) => {
                      const key: ChatFilterTab = `stage:${col.id}`;
                      const isSel = activeFilter === key;
                      const stageCount = stageChatCounts[col.id] ?? 0;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            setActiveFilter(isSel ? "all" : key);
                            setShowRailListsPopover(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            isSel
                              ? "bg-[#6c63ff] text-white"
                              : "text-[#18181b] hover:bg-[#f1effe]"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: isSel ? "#ffffff" : col.dotColor || "#6c63ff",
                              }}
                            />
                            <span className="truncate">{col.title}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {stageCount > 0 && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                  isSel
                                    ? "bg-white/20 text-white"
                                    : "bg-[#f1f5f9] text-[#64748b]"
                                }`}
                              >
                                {stageCount}
                              </span>
                            )}
                            {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 5. Arquivadas */}
              <button
                type="button"
                onClick={() => setActiveFilter("archived")}
                className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeFilter === "archived"
                    ? "bg-white/[0.12] text-white shadow-sm"
                    : "text-[#9ca3af] hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                <Archive className="w-4 h-4" />
                <span className="text-[10px] font-semibold">Arquivo</span>
                {counts.archived > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#ff6b3d] text-white font-bold text-[9px] flex items-center justify-center">
                    {counts.archived}
                  </span>
                )}
              </button>
            </div>

            {/* Rodapé da Rail: Status Conectado + Desconectar */}
            <div className="flex flex-col items-center gap-3 w-full px-2">
              <div
                title={
                  profile
                    ? `Conectado: ${profile.number} (${profile.name})`
                    : "Sessão WhatsApp ativa"
                }
                className="flex flex-col items-center gap-1"
              >
                <span className="relative flex h-2.5 w-2.5">
                  <span
                    className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      isReconnecting ? "bg-amber-400" : "bg-[#4ade80]"
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                      isReconnecting ? "bg-amber-500" : "bg-[#16a34a]"
                    }`}
                  />
                </span>
                <span className="text-[9.5px] font-semibold text-[#9ca3af] truncate max-w-[66px]">
                  {isReconnecting ? "Sync..." : profile?.number?.slice(-4) || "Online"}
                </span>
              </div>

              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isDisconnecting}
                title="Desconectar WhatsApp"
                className="w-full py-2.5 rounded-2xl text-[#9ca3af] hover:text-red-400 hover:bg-white/[0.05] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="text-[9.5px] font-semibold">Log out</span>
              </button>
            </div>
          </aside>

          {/* ==================================================== */}
          {/* B. COLUNA DE CONVERSAS (MODO CLARO #ffffff)          */}
          {/* ==================================================== */}
          <div
            className={`${
              mobileView === "chat" && activeChat ? "hidden lg:flex" : "flex"
            } w-full lg:w-[330px] xl:w-[350px] shrink-0 bg-[#ffffff] border-r border-[#eef0f6] flex-col h-full min-h-0 overflow-hidden`}
          >
            {/* ── MOBILE HEADER ("Mensagens" + Voltar ao SumiOS + Ações) ── */}
            <div className="lg:hidden px-4 pt-4 pb-2 flex items-center justify-between bg-white">
              <div className="flex items-center gap-2.5">
                <Link
                  href="/estudio"
                  title="Voltar ao SumiOS"
                  className="w-9 h-9 rounded-2xl bg-[#1e1f26] text-white flex items-center justify-center shadow-sm"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Link>
                <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                  Mensagens
                </h1>
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isReconnecting ? "bg-amber-400" : "bg-[#16a34a]"
                  }`}
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleForceSync(false)}
                  disabled={isSyncing}
                  title="Sincronizar"
                  className="w-10 h-10 rounded-2xl bg-[#f4f5f9] text-[#475569] hover:bg-[#e2e8f0] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${
                      isSyncing ? "animate-spin text-[#6c63ff]" : ""
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewChatModal}
                  title="Nova Conversa"
                  className="w-10 h-10 rounded-2xl bg-[#6c63ff] text-white flex items-center justify-center shadow-md shadow-[#6c63ff]/25 cursor-pointer"
                >
                  <SquarePen className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={isDisconnecting}
                  title="Desconectar WhatsApp"
                  className="w-10 h-10 rounded-2xl bg-[#f4f5f9] text-[#64748b] hover:text-red-500 flex items-center justify-center cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* ── MOBILE: CARROSSEL HORIZONTAL DE CONTATOS RÁPIDOS ── */}
            {quickCarouselChats.length > 0 && (
              <div className="lg:hidden px-4 py-2.5 flex items-center gap-3 overflow-x-auto no-scrollbar shrink-0 bg-white">
                {quickCarouselChats.map((c) => {
                  const pres = presenceByChat[c.id];
                  const isOn =
                    !c.isGroup &&
                    (Boolean(c.online) ||
                      pres === "available" ||
                      pres === "composing" ||
                      pres === "recording");
                  const firstName = c.name.split(" ")[0] || c.name;

                  return (
                    <button
                      key={`quick-${c.id}`}
                      type="button"
                      onClick={() => handleSelectChat(c.id)}
                      className="flex flex-col items-center gap-1 shrink-0 group cursor-pointer"
                    >
                      <div className="relative">
                        {c.avatar ? (
                          <img
                            src={c.avatar}
                            alt={c.name}
                            loading="lazy"
                            decoding="async"
                            className="w-14 h-14 rounded-[18px] object-cover border border-[#eef0f6] shadow-sm group-active:scale-95 transition-transform"
                          />
                        ) : (
                          <div
                            className={`w-14 h-14 rounded-[18px] flex items-center justify-center font-bold text-sm ${getAvatarBadgeColor(
                              c.color
                            )} shadow-sm`}
                          >
                            {c.isGroup ? <Users className="w-5 h-5" /> : c.initials}
                          </div>
                        )}
                        {isOn && (
                          <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#16a34a] ring-2 ring-white" />
                        )}
                      </div>
                      <span className="text-[11px] font-bold text-[#18181b] max-w-[58px] truncate">
                        {firstName}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* ── TOPO DA COLUNA: BUSCA LAVANDA CLARA + NOVA CONVERSA + SYNC ── */}
            <div className="p-3.5 pb-2 flex items-center gap-2 shrink-0">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8b89a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-[#f1effe] border border-transparent focus:border-[#6c63ff]/40 rounded-2xl pl-9 pr-3 py-2.5 text-xs font-medium text-[#1f2029] placeholder-[#8b89a6] outline-none transition-colors"
                />
              </div>

              <button
                type="button"
                onClick={handleOpenNewChatModal}
                title="Iniciar nova conversa"
                className="hidden lg:flex w-10 h-10 rounded-2xl bg-[#6c63ff] hover:bg-[#5a52e0] text-white items-center justify-center transition-colors shadow-sm cursor-pointer shrink-0"
              >
                <SquarePen className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleForceSync(false)}
                disabled={isSyncing}
                title="Sincronizar contatos, grupos e fotos"
                className="hidden lg:flex w-10 h-10 rounded-2xl bg-[#f4f5f9] hover:bg-[#eaeaf2] text-[#64748b] hover:text-[#18181b] items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isSyncing ? "animate-spin text-[#6c63ff]" : ""
                  }`}
                />
              </button>
            </div>

            {syncFeedback && (
              <div
                className={`mx-3.5 mb-2 px-3 py-2 rounded-xl border text-[11px] font-medium flex items-center justify-between gap-2 shrink-0 ${
                  syncFeedback.type === "error"
                    ? "bg-red-50 border-red-200 text-red-700"
                    : syncFeedback.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-[#f1effe] border-[#6c63ff]/20 text-[#4c1d95]"
                }`}
              >
                <span className="leading-snug">{syncFeedback.message}</span>
                {syncFeedback.type !== "info" && (
                  <button
                    type="button"
                    onClick={() => setSyncFeedback(null)}
                    aria-label="Fechar aviso"
                    className="p-0.5 rounded hover:bg-black/5 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Modal / Popover de "+ Nova Conversa" */}
            {renderNewChatPopover()}

            {/* Botão inteligente quando digita um telefone na busca geral */}
            {cleanSearchDigits.length >= 8 && (
              <div className="px-3.5 mb-2">
                <button
                  type="button"
                  disabled={isResolvingChat}
                  onClick={() =>
                    handleStartConversation({
                      number: cleanSearchDigits,
                    })
                  }
                  className="w-full flex items-center justify-between px-3.5 py-2 rounded-2xl bg-[#f1effe] hover:bg-[#e5e0fe] border border-[#6c63ff]/30 text-xs text-[#1e1b4b] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 truncate">
                    {isResolvingChat ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#6c63ff] animate-spin shrink-0" />
                    ) : (
                      <Phone className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
                    )}
                    <span className="font-semibold truncate">
                      {isResolvingChat
                        ? "Buscando contato no WhatsApp..."
                        : `Abrir conversa com +${cleanSearchDigits}`}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#6c63ff] text-white">
                    Abrir
                  </span>
                </button>
              </div>
            )}

            {/* Pills de Filtro */}
            <div className="px-3.5 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((prev) => !prev);
                  if (selectionMode) {
                    setSelectedChatIds([]);
                    setBulkSubmenu(null);
                  }
                }}
                title="Selecionar várias conversas"
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                  selectionMode || selectedChatIds.length > 0
                    ? "bg-[#1e1f26] text-white shadow-sm"
                    : "bg-[#f4f5f9] text-[#64748b] hover:bg-[#eaeaf2]"
                }`}
              >
                <CheckSquare className="w-3 h-3" />
                <span>{selectionMode ? "Cancelar" : "Selecionar"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeFilter === "all"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "bg-[#f4f5f9] text-[#64748b] hover:bg-[#eaeaf2]"
                }`}
              >
                Todas ({counts.all})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter("unread")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                  activeFilter === "unread"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "bg-[#f4f5f9] text-[#64748b] hover:bg-[#eaeaf2]"
                }`}
              >
                <span>Não lidas</span>
                {counts.unread > 0 && (
                  <span className="px-1.5 rounded-full text-[10px] bg-[#ff6b3d] text-white">
                    {counts.unread}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter("favorites")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                  activeFilter === "favorites"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "bg-[#f4f5f9] text-[#64748b] hover:bg-[#eaeaf2]"
                }`}
              >
                <Star className="w-3 h-3" />
                <span>Favoritos</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter("archived")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                  activeFilter === "archived"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "bg-[#f4f5f9] text-[#64748b] hover:bg-[#eaeaf2]"
                }`}
              >
                <Archive className="w-3 h-3" />
                <span>Arquivadas</span>
              </button>
            </div>

            {/* ── LISTA ROLÁVEL (INCLUI SEÇÃO "PINNED CHATS" 2-COLUNAS NO MOBILE) ── */}
            <div
              ref={chatsListRef}
              style={{ overflowAnchor: "none" }}
              className="flex-1 min-h-0 overflow-y-auto px-3 pb-4 space-y-1 no-scrollbar"
            >
              {/* Mobile Pinned Chats Grid (2 colunas estilo Dribbble Mobile) */}
              {pinnedOrFavChats.length > 0 &&
                activeFilter === "all" &&
                !searchQuery.trim() && (
                  <div className="lg:hidden px-1 pt-1 pb-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#18181b]">
                      <Pin className="w-3.5 h-3.5 text-[#18181b] rotate-45 fill-[#18181b]" />
                      <span>Pinned Chats</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {pinnedOrFavChats.slice(0, 2).map((pChat) => {
                        const pres = presenceByChat[pChat.id];
                        const isOn =
                          !pChat.isGroup &&
                          (Boolean(pChat.online) ||
                            pres === "available" ||
                            pres === "composing" ||
                            pres === "recording");

                        return (
                          <div
                            key={`pinned-card-${pChat.id}`}
                            onClick={() => handleSelectChat(pChat.id)}
                            className={`h-40 rounded-[24px] relative overflow-hidden cursor-pointer border border-[#eef0f6] shadow-md bg-gradient-to-b ${getPinnedCardGradient(
                              pChat.color
                            )} group`}
                          >
                            {pChat.avatar ? (
                              <img
                                src={pChat.avatar}
                                alt={pChat.name}
                                loading="lazy"
                                decoding="async"
                                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <div className="absolute inset-0 flex items-center justify-center text-3xl font-extrabold text-white/40">
                                {pChat.initials}
                              </div>
                            )}

                            {/* Gradiente escuro suave na base para leitura nítida */}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

                            {/* Topo do card */}
                            <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                              {pChat.unreadCount > 0 ? (
                                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#1e1f26] text-white font-extrabold text-[10px] flex items-center justify-center shadow">
                                  {pChat.unreadCount}
                                </span>
                              ) : (
                                <span className="w-6 h-6 rounded-full bg-white/80 backdrop-blur-md text-[#18181b] flex items-center justify-center">
                                  <CheckCheck className="w-3.5 h-3.5 text-[#6c63ff]" />
                                </span>
                              )}

                              {isOn && (
                                <span className="w-3 h-3 rounded-full bg-[#16a34a] ring-2 ring-white" />
                              )}
                            </div>

                            {/* Base do card */}
                            <div className="absolute bottom-3 left-3 right-3 text-left">
                              <h4 className="text-xs font-extrabold text-white truncate">
                                {pChat.name}
                              </h4>
                              <p className="text-[10.5px] text-white/85 truncate mt-0.5">
                                {pres === "composing"
                                  ? "digitando..."
                                  : pChat.lastMessage || "Toque para abrir"}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* Label "All Chats" no mobile */}
              <div className="lg:hidden px-1 pt-1 pb-1 flex items-center justify-between text-xs font-extrabold text-[#18181b]">
                <span className="flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-[#18181b] fill-[#18181b]" />
                  <span>All Chats</span>
                </span>
                <span className="text-[11px] font-semibold text-[#94a3b8]">
                  {filteredChats.length}
                </span>
              </div>

              {filteredChats.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#94a3b8]">
                  {activeFilter === "archived"
                    ? "Nenhuma conversa arquivada."
                    : activeFilter === "favorites"
                    ? "Nenhuma conversa favoritada."
                    : activeFilter === "unread"
                    ? "Nenhuma conversa não lida."
                    : activeFilter.startsWith("stage:")
                    ? "Nenhuma conversa nesta fase do funil."
                    : "Nenhuma conversa encontrada."}
                </div>
              ) : (
                filteredChats.map((chat) => (
                  <ChatListItem
                    key={chat.id}
                    chat={chat}
                    isActive={activeChatId === chat.id}
                    isMenuOpen={openMenuChatId === chat.id && menuSource === "list"}
                    presence={presenceByChat[chat.id]}
                    allLabels={whatsappLabels}
                    selectionMode={selectionMode || selectedChatIds.length > 0}
                    isSelected={selectedChatIds.includes(chat.id)}
                    onToggleSelect={toggleChatSelection}
                    onSelect={handleSelectChat}
                    onOpenMenu={handleOpenListMenu}
                    onAvatarError={handleAvatarError}
                    renderMenu={renderChatActionsMenu}
                  />
                ))
              )}
            </div>
          </div>

          {/* ==================================================== */}
          {/* C. ÁREA CENTRAL DO CHAT (MODO CLARO #f8f9fc)         */}
          {/* ==================================================== */}
          <div
            className={`${
              mobileView === "list" || !activeChat ? "hidden lg:flex" : "flex"
            } flex-1 flex-col min-w-0 min-h-0 h-full bg-[#f8f9fc] overflow-hidden`}
          >
            {activeChat ? (
              <>
                {/* Header Limpo Branco */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#eef0f6] flex items-center justify-between bg-white relative shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Botão ← Voltar no Mobile */}
                    <button
                      type="button"
                      onClick={() => setMobileView("list")}
                      title="Voltar para conversas"
                      className="lg:hidden w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#18181b] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    <div className="relative shrink-0">
                      {activeChat.avatar ? (
                        <img
                          src={activeChat.avatar}
                          alt={activeChat.name}
                          loading="lazy"
                          decoding="async"
                          onClick={() => activeChat.avatar && setAvatarViewerUrl(activeChat.avatar)}
                          title="Ampliar foto de perfil"
                          className="w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] object-cover shadow-sm cursor-pointer hover:opacity-90 transition-opacity"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <div
                          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] flex items-center justify-center font-bold text-xs ${getAvatarBadgeColor(
                            activeChat.color
                          )} shadow-sm`}
                        >
                          {activeChat.isGroup ? (
                            <Users className="w-5 h-5" />
                          ) : (
                            activeChat.initials
                          )}
                        </div>
                      )}
                      {!activeChat.isGroup &&
                        (Boolean(activeChat.online) ||
                          activePresence === "available" ||
                          activePresence === "composing" ||
                          activePresence === "recording") && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#16a34a] ring-2 ring-white" />
                        )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3
                          onClick={() => setShowInfoPanel((v) => !v)}
                          title="Abrir/fechar informações do perfil"
                          className="text-base sm:text-xl font-extrabold text-[#18181b] tracking-tight leading-snug truncate cursor-pointer hover:text-[#5b4bff] transition-colors"
                        >
                          {activeChat.name}
                        </h3>
                        {activeChat.isFavorite && (
                          <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                        )}
                        {activeChat.archived && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ece8fd] text-[#4c1d95]">
                            Arquivada
                          </span>
                        )}
                        {activeChat.isBlocked && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ffdcd5] text-[#7f1d1d]">
                            Bloqueado
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] sm:text-xs text-[#64748b] flex items-center gap-1.5 mt-0.5 truncate">
                        {activePresence === "composing" ? (
                          <span className="text-[#16a34a] font-bold animate-pulse">
                            digitando...
                          </span>
                        ) : activePresence === "recording" ? (
                          <span className="text-[#16a34a] font-bold animate-pulse">
                            gravando áudio...
                          </span>
                        ) : !activeChat.isGroup &&
                          (activePresence === "available" || Boolean(activeChat.online)) ? (
                          <span className="text-[#16a34a] font-bold">Online</span>
                        ) : (
                          <span className="text-[#64748b] font-medium">
                            {activeChat.isGroup ? "Grupo do WhatsApp" : "WhatsApp"}
                          </span>
                        )}
                        <span>·</span>
                        <span className="text-[#94a3b8] truncate">{activeChat.number}</span>
                      </p>
                    </div>
                  </div>

                  {/* Botões Circulares Minimalistas à Direita */}
                  <div className="flex items-center gap-2 relative shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatSearch((v) => !v);
                        setChatSearchQuery("");
                      }}
                      title="Buscar nesta conversa"
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        showChatSearch
                          ? "bg-[#6c63ff] text-white shadow-sm"
                          : "bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569]"
                      }`}
                    >
                      <Search className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => executeChatAction(activeChat.id, "toggleFavorite")}
                      title={
                        activeChat.isFavorite
                          ? "Remover dos Favoritos"
                          : "Adicionar aos Favoritos"
                      }
                      className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          activeChat.isFavorite ? "text-amber-400 fill-amber-400" : ""
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowInfoPanel((prev) => !prev)}
                      title="Mostrar/Ocultar Painel de Informações"
                      className={`hidden xl:flex w-9 h-9 rounded-full items-center justify-center transition-colors cursor-pointer ${
                        showInfoPanel
                          ? "bg-[#6c63ff] text-white shadow-sm"
                          : "bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569]"
                      }`}
                    >
                      <PanelRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (openMenuChatId === activeChat.id && menuSource === "header") {
                          setOpenMenuChatId(null);
                          setMenuSource(null);
                        } else {
                          setOpenMenuChatId(activeChat.id);
                          setMenuSource("header");
                          setActiveSubmenu(null);
                        }
                      }}
                      title="Mais ações da conversa"
                      className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openMenuChatId === activeChat.id &&
                      menuSource === "header" &&
                      renderChatActionsMenu(activeChat, "right-0 top-11")}
                  </div>
                </div>

                {/* Barra de busca interna na conversa */}
                {showChatSearch && (
                  <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-[#eef0f6] flex items-center gap-2 shrink-0">
                    <Search className="w-4 h-4 text-[#94a3b8] shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Buscar mensagem nesta conversa..."
                      value={chatSearchQuery}
                      onChange={(e) => setChatSearchQuery(e.target.value)}
                      className="flex-1 bg-[#f4f5f9] rounded-full px-3.5 py-1.5 text-xs text-[#18181b] placeholder-[#94a3b8] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatSearch(false);
                        setChatSearchQuery("");
                      }}
                      className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#64748b] flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Área de Mensagens Clara (#f8f9fc) */}
                <div className="relative flex-1 min-h-0 flex flex-col bg-[#f8f9fc]">
                  {floatingDateLabel && (
                    <div
                      className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 transition-opacity duration-200 ${
                        showFloatingDate ? "opacity-100" : "opacity-0"
                      }`}
                    >
                      <span className="inline-flex items-center px-3.5 py-1 rounded-full text-[11px] font-bold bg-[#18181b]/85 text-white shadow-md backdrop-blur-xs">
                        {floatingDateLabel}
                      </span>
                    </div>
                  )}
                  <div
                    ref={messagesContainerRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                      isNearBottomRef.current = distFromBottom <= 140;
                      setShowScrollDown(distFromBottom > 240);

                      const scrolledDelta = Math.abs(el.scrollTop - prevScrollTopRef.current);
                      prevScrollTopRef.current = el.scrollTop;
                      if (scrolledDelta > 2) {
                        const containerTop = el.getBoundingClientRect().top;
                        const nodes = el.querySelectorAll<HTMLElement>("[data-msg-date]");
                        let topVisibleDate = "";
                        for (let i = 0; i < nodes.length; i++) {
                          const rect = nodes[i].getBoundingClientRect();
                          if (rect.bottom >= containerTop + 8) {
                            topVisibleDate = nodes[i].dataset.msgDate || "";
                            if (topVisibleDate) break;
                          }
                        }
                        if (topVisibleDate) {
                          setFloatingDateLabel(topVisibleDate);
                          setShowFloatingDate(true);
                          if (scrollDateHideTimerRef.current) {
                            clearTimeout(scrollDateHideTimerRef.current);
                          }
                          scrollDateHideTimerRef.current = setTimeout(() => {
                            setShowFloatingDate(false);
                          }, 1200);
                        }
                      }
                    }}
                    className="flex-1 min-h-0 px-4 sm:px-7 py-5 overflow-y-auto space-y-3.5 bg-[#f8f9fc] no-scrollbar relative"
                  >
                  <div className="text-center my-1">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[10.5px] font-medium text-[#64748b] bg-white border border-[#eef0f6] shadow-2xs">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#6c63ff]" />
                      <span>Mensagens protegidas com criptografia de ponta a ponta</span>
                    </span>
                  </div>

                  {/* Botão de Puxar Histórico Antigo do WhatsApp */}
                  {messages.length > 0 && (
                    <div className="text-center my-2">
                      <button
                        type="button"
                        onClick={handleLoadOlderMessages}
                        disabled={loadingOlderHistory}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-[#475569] bg-white hover:bg-[#f1effe] hover:text-[#6c63ff] border border-[#eef0f6] shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {loadingOlderHistory ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6c63ff]" />
                        ) : (
                          <History className="w-3.5 h-3.5 text-[#6c63ff]" />
                        )}
                        <span>
                          {loadingOlderHistory
                            ? "Buscando histórico no WhatsApp..."
                            : messages.length > visibleMsgLimit
                            ? `Carregar mensagens anteriores (${messages.length - visibleMsgLimit})`
                            : "Carregar mensagens anteriores do WhatsApp"}
                        </span>
                      </button>
                    </div>
                  )}

                  {loadingMessages ? (
                    <div className="flex items-center justify-center py-12 text-[#64748b] gap-2 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin text-[#6c63ff]" />
                      <span>Carregando histórico...</span>
                    </div>
                  ) : visibleMessages.length === 0 ? (
                    <div className="text-center py-12 text-xs text-[#94a3b8]">
                      Nenhuma mensagem registrada nesta conversa. Envie uma mensagem abaixo para iniciar!
                    </div>
                  ) : (
                    visibleMessages
                      .filter((m) =>
                        !chatSearchQuery.trim()
                          ? true
                          : (m.text || "").toLowerCase().includes(chatSearchQuery.toLowerCase().trim())
                      )
                      .map((msg) => (
                      <div key={msg.id} data-msg-date={formatWhatsAppDateLabel(msg._ts) || "Hoje"}>
                        <MessageBubble
                          msg={msg}
                          activeChatName={activeChat.name}
                          activeChatAvatar={activeChat.avatar}
                          activeChatInitials={activeChat.initials}
                          activeChatColor={activeChat.color}
                          localMediaData={loadedMedia[msg.id]}
                          isHighlighted={highlightedMsgId === msg.id}
                          onReply={setReplyingTo}
                          onJumpToMessage={handleJumpToMessage}
                          onDeleteMessage={handleDeleteMessage}
                          onRetryMessage={handleRetryMessage}
                          onStartContactChat={(phone, name) =>
                            handleStartConversation({ number: phone, name })
                          }
                        />
                      </div>
                    ))
                  )}

                  {/* Balão Animado de "Digitando..." / "Gravando áudio..." */}
                  {(activePresence === "composing" || activePresence === "recording") && (
                    <div className="flex items-end gap-2.5">
                      {activeChat.avatar ? (
                        <img
                          src={activeChat.avatar}
                          alt={activeChat.name}
                          className="w-8 h-8 rounded-[12px] object-cover shrink-0 shadow-sm"
                        />
                      ) : (
                        <div
                          className={`w-8 h-8 rounded-[12px] flex items-center justify-center font-bold text-[10px] ${getAvatarBadgeColor(
                            activeChat.color
                          )}`}
                        >
                          {activeChat.initials}
                        </div>
                      )}
                      <div className="bg-white border border-[#eef0f6] rounded-[20px] rounded-tl-md px-4 py-3 shadow-sm flex items-center gap-2">
                        <div className="flex items-center gap-1">
                          <span
                            className="w-2 h-2 rounded-full bg-[#6c63ff] animate-bounce"
                            style={{ animationDelay: "0ms" }}
                          />
                          <span
                            className="w-2 h-2 rounded-full bg-[#6c63ff] animate-bounce"
                            style={{ animationDelay: "150ms" }}
                          />
                          <span
                            className="w-2 h-2 rounded-full bg-[#6c63ff] animate-bounce"
                            style={{ animationDelay: "300ms" }}
                          />
                        </div>
                        {activePresence === "recording" && (
                          <span className="text-[11px] text-[#64748b] ml-1">
                            gravando áudio...
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {showScrollDown && (
                  <button
                    type="button"
                    onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
                    title="Ir para a última mensagem"
                    className="absolute bottom-4 right-5 w-9 h-9 rounded-full bg-white border border-[#eef0f6] shadow-lg text-[#6c63ff] hover:bg-[#f1effe] flex items-center justify-center transition-colors cursor-pointer z-20"
                  >
                    <ChevronDown className="w-5 h-5" />
                  </button>
                )}
              </div>

              {/* Footer de Envio Isolado e Memoizado */}
                <ChatInputFooter
                  activeChatId={activeChatId}
                  activeChatName={activeChat.name}
                  isSending={isSending}
                  replyingTo={replyingTo}
                  initialDraft={pendingDraft}
                  onDraftConsumed={() => setPendingDraft(null)}
                  onCancelReply={handleCancelReply}
                  onSend={handleSendFromFooter}
                />
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#64748b]">
                <div className="w-16 h-16 rounded-3xl bg-[#f1effe] flex items-center justify-center mb-4">
                  <MessageCircle className="w-8 h-8 text-[#6c63ff]" />
                </div>
                {pendingDraft ? (
                  <div className="max-w-md w-full space-y-3">
                    <h3 className="text-[#18181b] font-extrabold text-base">
                      Mensagem pronta para enviar
                    </h3>
                    <p className="text-xs text-[#64748b]">
                      Clique em qualquer contato na lista ao lado para preencher o campo de envio automaticamente.
                    </p>
                    <div className="bg-white border border-[#eef0f6] rounded-2xl p-4 text-left text-xs text-[#18181b] whitespace-pre-wrap shadow-xs max-h-48 overflow-y-auto">
                      {pendingDraft}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingDraft(null)}
                      className="text-xs font-semibold text-[#94a3b8] hover:text-red-500 cursor-pointer"
                    >
                      Descartar rascunho
                    </button>
                  </div>
                ) : (
                  <>
                    <h3 className="text-[#18181b] font-extrabold text-base">
                      Nenhuma conversa selecionada
                    </h3>
                    <p className="text-xs text-[#64748b] mt-1 max-w-xs">
                      Selecione um contato à esquerda ou clique no botão de nova mensagem para iniciar.
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ==================================================== */}
          {/* D. PAINEL DIREITO — GROUP / CONTACT INFO (MODO CLARO)*/}
          {/* ==================================================== */}
          {activeChat && showInfoPanel && (
            <>
              <div
                className="fixed inset-0 bg-black/35 z-30 xl:hidden"
                onClick={() => setShowInfoPanel(false)}
              />
              <aside className="fixed inset-y-0 right-0 z-40 w-[min(320px,92vw)] shadow-2xl xl:static xl:z-auto xl:w-[300px] xl:shadow-none shrink-0 bg-white border-l border-[#eef0f6] flex flex-col p-4 gap-4 overflow-y-auto no-scrollbar">
              {/* Card Superior: Arquivos & Mídias */}
              <div className="bg-[#f8f9fc] rounded-[24px] p-4 border border-[#eef0f6] space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-base font-extrabold text-[#18181b] tracking-tight">
                    {activeChat.isGroup ? "Group Info" : "Contact Info"}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowInfoPanel(false)}
                    title="Fechar painel"
                    className="w-6 h-6 rounded-full hover:bg-black/5 text-[#64748b] hover:text-[#18181b] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs font-bold text-[#64748b]">Arquivos & Mídias</p>

                {/* Fotos Recentes (Mini Grid 2 Colunas) */}
                {mediaStats.recentPhotos.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {mediaStats.recentPhotos.slice(0, 2).map((p) => {
                      const url = `/api/whatsapp/media?id=${encodeURIComponent(p.id)}`;
                      return (
                        <img
                          key={`thumb-${p.id}`}
                          src={url}
                          alt="Mídia"
                          loading="lazy"
                          onClick={() => window.open(url, "_blank")}
                          className="w-full h-20 rounded-2xl object-cover border border-black/5 cursor-pointer hover:opacity-90 transition-opacity shadow-2xs"
                        />
                      );
                    })}
                  </div>
                )}

                {/* Contadores Reais de Mídia da Conversa */}
                <div className="space-y-1.5 pt-1 text-xs">
                  <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-white border border-[#eef0f6]">
                    <div className="flex items-center gap-2.5 text-[#475569] font-medium">
                      <ImageIcon className="w-4 h-4 text-[#6c63ff]" />
                      <span>Fotos</span>
                    </div>
                    <span className="font-extrabold text-[#18181b]">
                      {mediaStats.photosCount}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-white border border-[#eef0f6]">
                    <div className="flex items-center gap-2.5 text-[#475569] font-medium">
                      <Video className="w-4 h-4 text-[#6c63ff]" />
                      <span>Vídeos</span>
                    </div>
                    <span className="font-extrabold text-[#18181b]">
                      {mediaStats.videosCount}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-white border border-[#eef0f6]">
                    <div className="flex items-center gap-2.5 text-[#475569] font-medium">
                      <Music className="w-4 h-4 text-[#6c63ff]" />
                      <span>Áudios / Voz</span>
                    </div>
                    <span className="font-extrabold text-[#18181b]">
                      {mediaStats.audiosCount}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-white border border-[#eef0f6]">
                    <div className="flex items-center gap-2.5 text-[#475569] font-medium">
                      <FileText className="w-4 h-4 text-[#6c63ff]" />
                      <span>Documentos</span>
                    </div>
                    <span className="font-extrabold text-[#18181b]">
                      {mediaStats.docsCount}
                    </span>
                  </div>
                </div>
              </div>

              {/* Card Inferior Pastel Lavanda (#ece8fd — Exatamente como a referência Dribbble) */}
              <div className="bg-[#ece8fd] text-[#1e1b4b] rounded-[24px] p-4 flex-1 flex flex-col justify-between shadow-sm">
                <div className="space-y-3">
                  {/* Resumo do Contato */}
                  <div className="flex items-start gap-3 pb-3 border-b border-[#1e1b4b]/10">
                    {activeChat.avatar ? (
                      <img
                        src={activeChat.avatar}
                        alt={activeChat.name}
                        onError={() => handleAvatarError(activeChat.id, activeChat.avatar || "")}
                        className="w-12 h-12 rounded-[16px] object-cover shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-[16px] bg-[#6c63ff] text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm">
                        {activeChat.initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      {editingContactName ? (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const trimmed = editingNameDraft.trim();
                            if (!trimmed) return;
                            await executeChatAction(activeChat.id, "renameContact", { name: trimmed });
                            setEditingContactName(false);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            value={editingNameDraft}
                            onChange={(e) => setEditingNameDraft(e.target.value)}
                            autoFocus
                            className="w-full px-2 py-1 rounded-lg bg-white text-xs font-bold text-[#18181b] border border-[#6c63ff] outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 rounded-lg bg-[#6c63ff] text-white text-[10px] font-bold cursor-pointer"
                          >
                            OK
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <h5 className="font-extrabold text-sm text-[#1e1b4b] truncate">
                            {activeChat.name}
                          </h5>
                          {businessProfile?.isVerified && (
                            <span title="Conta Oficialmente Verificada">
                              <BadgeCheck className="w-4 h-4 text-[#16a34a] shrink-0" />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNameDraft(activeChat.name);
                              setEditingContactName(true);
                            }}
                            title="Editar nome do contato no SUMIOS"
                            className="p-1 rounded-full hover:bg-white/70 text-[#4c1d95]/70 hover:text-[#1e1b4b] cursor-pointer shrink-0"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                      <p className="text-[11px] font-semibold text-[#4c1d95]/80 truncate">
                        {activeChat.number}
                      </p>

                      {businessProfile?.isBusiness && (
                        <div className="mt-1.5 space-y-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-white/80 text-[#4c1d95]">
                            <Briefcase className="w-2.5 h-2.5" />
                            <span>
                              Conta Comercial
                              {businessProfile.category ? ` · ${businessProfile.category}` : ""}
                            </span>
                          </span>
                          {businessProfile.description && (
                            <p className="text-[10.5px] text-[#1e1b4b]/80 line-clamp-2">
                              {businessProfile.description}
                            </p>
                          )}
                          {businessProfile.address && (
                            <p className="text-[10px] text-[#4c1d95]/80 truncate">
                              📍 {businessProfile.address}
                            </p>
                          )}
                          {businessProfile.website && businessProfile.website.length > 0 && (
                            <a
                              href={businessProfile.website[0]}
                              target="_blank"
                              rel="noreferrer"
                              className="block text-[10px] font-bold text-[#6c63ff] hover:underline truncate"
                            >
                              {businessProfile.website[0]}
                            </a>
                          )}
                        </div>
                      )}

                      {activeChat.lists && activeChat.lists.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {activeChat.lists.map((l) => (
                            <span
                              key={l}
                              className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-[#6c63ff] text-white"
                            >
                              {l}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ações Rápidas Contrastadas */}
                  <div className="space-y-1.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => executeChatAction(activeChat.id, "toggleFavorite")}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/80 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer shadow-2xs"
                    >
                      <span className="flex items-center gap-2">
                        <Star
                          className={`w-3.5 h-3.5 ${
                            activeChat.isFavorite
                              ? "text-amber-500 fill-amber-500"
                              : "text-[#6c63ff]"
                          }`}
                        />
                        <span>
                          {activeChat.isFavorite ? "Favoritado" : "Favoritar contato"}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        loadLeadsFromStorage();
                        void loadLeadsFromServer();
                        setShowLeadModal(true);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/80 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer shadow-2xs"
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-[#6c63ff]" />
                        <span>Ficha do Lead</span>
                      </span>
                      {activeChatLead && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#6c63ff]/15 text-[#6c63ff]">
                          {activeChatLead.value > 0
                            ? `R$ ${activeChatLead.value.toLocaleString("pt-BR")}`
                            : "Salvo"}
                        </span>
                      )}
                    </button>

                    {/* Atribuir contato a um card existente da aba Leads */}
                    <div className="rounded-xl bg-white/80 p-2.5 shadow-2xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (!showAssignLeadPicker) {
                              loadLeadsFromStorage();
                              void loadLeadsFromServer();
                            }
                            setShowAssignLeadPicker((prev) => !prev);
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Link2 className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
                            <span className="text-[12px] font-bold text-[#1e1b4b] truncate">
                              {activeChatLead
                                ? activeChatLead.title
                                : "Atribuir a um card (Leads)"}
                            </span>
                          </span>
                          <span className="text-[10px] font-extrabold text-[#6c63ff] shrink-0 ml-1">
                            {showAssignLeadPicker
                              ? "Fechar"
                              : activeChatLead
                              ? "Trocar"
                              : "Selecionar"}
                          </span>
                        </button>
                        {activeChatLead && (
                          <button
                            type="button"
                            onClick={() => void handleAssignContactToLeadCard(null)}
                            disabled={assigningLeadId === activeChatLead.id}
                            title="Desvincular card"
                            className="p-1 rounded-lg text-[#64748b] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {activeChatLead && !showAssignLeadPicker && (
                        <div className="flex items-center justify-between text-[10.5px] text-[#475569] px-0.5">
                          <span className="truncate font-semibold">
                            {activeChatLead.clientName || "Sem cliente"}
                          </span>
                          <span className="shrink-0 font-bold text-[#6c63ff]">
                            {leadsColumns.find((c) => c.id === activeChatLead.columnId)?.title ||
                              "Funil"}
                          </span>
                        </div>
                      )}

                      {showAssignLeadPicker && (
                        <div className="pt-1 border-t border-[#e2e8f0]/80 space-y-1.5">
                          <div className="relative">
                            <Search className="w-3 h-3 text-[#94a3b8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={assignLeadSearch}
                              onChange={(e) => setAssignLeadSearch(e.target.value)}
                              placeholder="Buscar card em Leads..."
                              className="w-full h-7 pl-7 pr-2.5 rounded-lg bg-[#f4f5f9] text-[11px] font-medium text-[#18181b] placeholder:text-[#94a3b8] focus:outline-none focus:ring-2 focus:ring-[#6c63ff]/30"
                            />
                          </div>
                          <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                            {leadsData
                              .filter((lead) => {
                                const q = assignLeadSearch.trim().toLowerCase();
                                if (!q) return true;
                                const colTitle =
                                  leadsColumns.find((c) => c.id === lead.columnId)?.title || "";
                                return (
                                  lead.title.toLowerCase().includes(q) ||
                                  (lead.clientName || "").toLowerCase().includes(q) ||
                                  colTitle.toLowerCase().includes(q)
                                );
                              })
                              .map((lead) => {
                                const col = leadsColumns.find((c) => c.id === lead.columnId);
                                const isLinked = activeChatLead?.id === lead.id;
                                return (
                                  <button
                                    key={lead.id}
                                    type="button"
                                    onClick={() => void handleAssignContactToLeadCard(lead.id)}
                                    disabled={assigningLeadId === lead.id}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                      isLinked
                                        ? "bg-[#6c63ff]/12 border border-[#6c63ff]/30"
                                        : "hover:bg-[#f4f5f9]"
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <p className="text-[11.5px] font-bold text-[#18181b] truncate">
                                        {lead.title}
                                      </p>
                                      <p className="text-[10px] text-[#64748b] truncate flex items-center gap-1">
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ backgroundColor: col?.dotColor || "#6c63ff" }}
                                        />
                                        <span>{col?.title || "Etapa"}</span>
                                        {lead.clientName ? ` · ${lead.clientName}` : ""}
                                      </p>
                                    </div>
                                    <span className="text-[10px] font-extrabold text-[#18181b] shrink-0">
                                      {isLinked ? (
                                        <Check className="w-3.5 h-3.5 text-[#6c63ff]" />
                                      ) : lead.value > 0 ? (
                                        `R$ ${lead.value.toLocaleString("pt-BR")}`
                                      ) : (
                                        "Vincular"
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            {leadsData.length === 0 && (
                              <p className="text-[11px] text-[#64748b] text-center py-2">
                                Nenhum card encontrado na aba Leads.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        executeChatAction(
                          activeChat.id,
                          activeChat.archived ? "unarchive" : "archive"
                        )
                      }
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/80 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer shadow-2xs"
                    >
                      <span className="flex items-center gap-2">
                        <Archive className="w-3.5 h-3.5 text-[#6c63ff]" />
                        <span>
                          {activeChat.archived ? "Desarquivar" : "Arquivar conversa"}
                        </span>
                      </span>
                    </button>

                    {/* Funil de Leads sincronizado com a aba Leads */}
                    <div className="pt-1">
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#4c1d95]/70 px-1">
                        Funil de Leads
                      </span>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {leadsColumns.map((col) => {
                          const isCurrentStage = activeChatLead?.columnId === col.id;
                          return (
                            <button
                              key={`lead-col-${col.id}`}
                              type="button"
                              onClick={() => handleMoveContactToLeadColumn(col.id)}
                              title={col.subtitle || col.title}
                              className={`px-2.5 py-1 rounded-full text-[10.5px] font-extrabold transition-colors cursor-pointer flex items-center gap-1.5 ${
                                isCurrentStage
                                  ? "bg-[#6c63ff] text-white shadow-sm"
                                  : "bg-white/80 hover:bg-white text-[#1e1b4b]"
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{
                                  backgroundColor: isCurrentStage ? "#ffffff" : col.dotColor,
                                }}
                              />
                              <span>{col.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Responsável (registra evento de sistema na timeline) */}
                    <div className="pt-1.5">
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#4c1d95]/70 px-1 flex items-center gap-1">
                        <UserCheck className="w-3 h-3" />
                        <span>Responsável</span>
                      </span>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAssignOwner(ownerDraft);
                        }}
                        className="flex items-center gap-1.5 mt-1"
                      >
                        <input
                          type="text"
                          value={ownerDraft}
                          onChange={(e) => setOwnerDraft(e.target.value)}
                          placeholder="Definir responsável..."
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white/85 text-[11px] font-semibold text-[#1e1b4b] placeholder-[#64748b] outline-none border border-white focus:border-[#6c63ff]"
                        />
                        <button
                          type="submit"
                          disabled={savingOwner || !ownerDraft.trim()}
                          className="px-2.5 py-1.5 rounded-xl bg-[#6c63ff] hover:bg-[#5a52e0] disabled:opacity-40 text-white text-[10.5px] font-bold cursor-pointer shrink-0"
                        >
                          {savingOwner ? "..." : "Atribuir"}
                        </button>
                      </form>
                    </div>

                    {/* Vincular Agendamento */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowScheduleForm((v) => !v)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/80 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer shadow-2xs"
                      >
                        <span className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#6c63ff]" />
                          <span>Vincular agendamento</span>
                        </span>
                        <Plus className="w-3.5 h-3.5 text-[#6c63ff]" />
                      </button>

                      {scheduleFeedback && (
                        <div className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-white/90 text-[10.5px] font-bold text-[#16a34a] flex items-center justify-between gap-2">
                          <span className="truncate">{scheduleFeedback}</span>
                          <Link href="/calendario" className="text-[#6c63ff] underline shrink-0">
                            Ver
                          </Link>
                        </div>
                      )}

                      {showScheduleForm && (
                        <form
                          onSubmit={handleCreateChatAppointment}
                          className="mt-2 p-2.5 rounded-2xl bg-white/90 space-y-2 border border-white"
                        >
                          <input
                            type="text"
                            value={scheduleTitle}
                            onChange={(e) => setScheduleTitle(e.target.value)}
                            placeholder={`Reunião com ${activeChat.name}`}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#f8f9fc] text-[11px] font-semibold text-[#18181b] outline-none border border-[#eef0f6] focus:border-[#6c63ff]"
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="date"
                              value={scheduleDate}
                              onChange={(e) => setScheduleDate(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-[#f8f9fc] text-[11px] font-semibold text-[#18181b] outline-none border border-[#eef0f6]"
                              required
                            />
                            <input
                              type="time"
                              value={scheduleTime}
                              onChange={(e) => setScheduleTime(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-[#f8f9fc] text-[11px] font-semibold text-[#18181b] outline-none border border-[#eef0f6]"
                              required
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={scheduleSaving}
                            className="w-full py-1.5 rounded-xl bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {scheduleSaving ? "Agendando..." : "Salvar na agenda"}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                </div>

                {/* Rodapé do Card Lavanda: Limpar & Bloquear */}
                <div className="pt-3 mt-3 border-t border-[#1e1b4b]/10 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openConfirm({
                        title: "Tem certeza?",
                        message: `Deseja limpar as mensagens da conversa com ${activeChat.name}?`,
                        tone: "danger",
                        onConfirm: () => executeChatAction(activeChat.id, "clear"),
                      })
                    }
                    className="flex-1 py-2 px-2.5 rounded-xl bg-white/80 hover:bg-white text-[#1e1b4b] text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Limpar</span>
                  </button>

                  {!activeChat.isGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        const act = activeChat.isBlocked ? "unblock" : "block";
                        openConfirm({
                          title: "Tem certeza?",
                          message: activeChat.isBlocked
                            ? `Deseja desbloquear ${activeChat.name}?`
                            : `Deseja bloquear ${activeChat.name}?`,
                          tone: activeChat.isBlocked ? "primary" : "danger",
                          onConfirm: () => executeChatAction(activeChat.id, act),
                        });
                      }}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-900 text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{activeChat.isBlocked ? "Desbloq." : "Bloquear"}</span>
                    </button>
                  )}
                </div>
              </div>
            </aside>
            </>
          )}
        </div>
      )}

      {/* Modal Ficha do Lead integrada com a aba Leads */}
      <LeadModal
        isOpen={showLeadModal}
        onClose={() => setShowLeadModal(false)}
        onSave={handleSaveLeadFromWhatsApp}
        onDelete={handleDeleteLeadFromWhatsApp}
        leadToEdit={activeChatLead}
        columns={leadsColumns}
        defaultColumnId={leadsColumns[0]?.id}
        defaultClientName={activeChat?.name || ""}
      />

      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        tone={confirmState.tone}
        confirmLabel="Sim"
        cancelLabel="Não"
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, isOpen: false }))}
      />

      {/* Barra de Ações em Massa do WhatsApp */}
      <BulkActionBar
        selectedCount={selectedChatIds.length}
        totalCount={filteredChats.length}
        onSelectAll={() => setSelectedChatIds(filteredChats.map((c) => c.id))}
        onClear={() => {
          setSelectedChatIds([]);
          setSelectionMode(false);
          setBulkSubmenu(null);
        }}
      >
        <button
          type="button"
          onClick={() => handleBulkChatAction("markRead")}
          className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <CheckCheck className="w-3.5 h-3.5 text-[#a5b4fc]" />
          <span>Ler</span>
        </button>
        <button
          type="button"
          onClick={() =>
            handleBulkChatAction(activeFilter === "archived" ? "unarchive" : "archive")
          }
          className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Archive className="w-3.5 h-3.5" />
          <span>{activeFilter === "archived" ? "Desarquivar" : "Arquivar"}</span>
        </button>
        <button
          type="button"
          onClick={() => handleBulkChatAction("mute")}
          className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <BellOff className="w-3.5 h-3.5" />
          <span>Silenciar</span>
        </button>
        <button
          type="button"
          onClick={() => handleBulkChatAction("block")}
          className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-amber-500/30 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Ban className="w-3.5 h-3.5" />
          <span>Bloquear</span>
        </button>

        {/* Mudar fase do funil em massa */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setBulkSubmenu((prev) => (prev === "funnel" ? null : "funnel"))
            }
            className="px-3 py-1.5 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Funil</span>
          </button>
          {bulkSubmenu === "funnel" && (
            <div className="fixed bottom-32 left-1/2 -translate-x-1/2 bg-white border border-[#eef0f6] rounded-2xl p-2 shadow-2xl z-[100] min-w-[200px] text-[#18181b] space-y-1">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94a3b8] px-2.5 py-1">
                Mover para fase do funil
              </p>
              {leadsColumns.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => handleBulkMoveStage(col.id)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#f1effe] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: col.dotColor }}
                  />
                  <span>{col.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Atribuir etiqueta oficial em massa */}
        {whatsappLabels.length > 0 && (
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setBulkSubmenu((prev) => (prev === "list" ? null : "list"))
              }
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Etiqueta</span>
            </button>
            {bulkSubmenu === "list" && (
              <div className="fixed bottom-32 left-1/2 -translate-x-1/2 bg-white border border-[#eef0f6] rounded-2xl p-2 shadow-2xl z-[100] min-w-[220px] max-h-[60dvh] overflow-y-auto text-[#18181b] space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94a3b8] px-2.5 py-1">
                  Aplicar etiqueta (WhatsApp)
                </p>
                {whatsappLabels.map((lbl) => {
                  const selectedChatsObjs = chats.filter((c) =>
                    selectedChatIds.includes(c.id)
                  );
                  const countWithLabel = selectedChatsObjs.filter((c) =>
                    c.labels?.includes(lbl.id)
                  ).length;
                  const allHave =
                    selectedChatsObjs.length > 0 &&
                    countWithLabel === selectedChatsObjs.length;
                  const someHave = countWithLabel > 0 && !allHave;

                  return (
                    <button
                      key={lbl.id}
                      type="button"
                      onClick={() => handleBulkChatAction("assignLabel", { labelId: lbl.id })}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        allHave
                          ? "bg-[#f1effe] text-[#6c63ff]"
                          : "hover:bg-[#f1effe]"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: lbl.color }}
                        />
                        <span className="truncate">{lbl.name}</span>
                      </span>
                      {allHave && <Check className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />}
                      {someHave && (
                        <span className="text-[10px] font-bold text-[#6c63ff] px-1.5 py-0.5 rounded-full bg-[#f1effe]">
                          {countWithLabel}/{selectedChatsObjs.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => handleBulkChatAction("delete")}
          className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Excluir</span>
        </button>
      </BulkActionBar>

      {/* Visualizador de Foto de Perfil (não desmonta o chat nem apaga rascunho/scroll) */}
      {avatarViewerUrl && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAvatarViewerUrl(null)}
        >
          <div
            className="relative max-w-lg w-full flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAvatarViewerUrl(null)}
              title="Fechar (ESC)"
              aria-label="Fechar visualizador"
              className="absolute -top-11 right-0 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={avatarViewerUrl}
              alt="Foto de perfil ampliada"
              className="max-h-[80dvh] max-w-full rounded-2xl object-contain bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
