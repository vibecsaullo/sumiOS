"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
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
  Reply,
  History,
  ArrowLeft,
} from "lucide-react";
import {
  WhatsAppChat,
  WhatsAppMessage,
  WhatsAppProfile,
  WhatsAppConnectionStatus,
} from "@/lib/whatsapp/types";

const PASTEL_COLORS = ["mint", "lavender", "ice", "amber", "coral"] as const;

type ChatFilterTab = "all" | "unread" | "favorites" | "archived" | `list:${string}`;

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
      return "bg-[#d8f3e5] text-[#14532d]";
  }
}

function getPinnedCardGradient(color: WhatsAppChat["color"]) {
  switch (color) {
    case "mint":
      return "from-[#14532d] via-[#1b4332] to-[#0e0e11]";
    case "lavender":
      return "from-[#4c1d95] via-[#3b1c71] to-[#0e0e11]";
    case "ice":
      return "from-[#0c4a6e] via-[#164e63] to-[#0e0e11]";
    case "amber":
      return "from-[#78350f] via-[#5c2d16] to-[#0e0e11]";
    case "coral":
      return "from-[#7f1d1d] via-[#5c1919] to-[#0e0e11]";
    default:
      return "from-[#4c1d95] via-[#2e1065] to-[#0e0e11]";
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

// ─── 0. Styled Waveform Audio Player (Dribbble Reference Style) ──────────────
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
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  return (
    <div
      className={`flex items-center gap-3 py-1.5 px-2 rounded-2xl min-w-[220px] sm:min-w-[250px] ${
        isMe ? "bg-black/15" : "bg-black/20"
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
            ? "bg-white text-[#6c5ce7]"
            : "bg-[#6c5ce7] text-white hover:bg-[#5b4bc4]"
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
                  ? "bg-[#8b7cf6]"
                  : "bg-white/20"
              }`}
            />
          );
        })}
      </div>

      <span
        className={`text-[11px] font-semibold tabular-nums shrink-0 ${
          isMe ? "text-white/90" : "text-[#a1a1aa]"
        }`}
      >
        {playing || currentTime > 0
          ? formatAudioSeconds(currentTime)
          : duration > 0
          ? formatAudioSeconds(duration)
          : "0:15"}
      </span>
    </div>
  );
});

// ─── 1. Memoized Chat List Item (Dribbble Rounded-14 Avatar & Badges) ────────
interface ChatListItemProps {
  chat: WhatsAppChat;
  isActive: boolean;
  isMenuOpen: boolean;
  presence?: string;
  onSelect: (chatId: string) => void;
  onOpenMenu: (chatId: string, e?: React.MouseEvent) => void;
  renderMenu: (chat: WhatsAppChat, posClass: string) => React.ReactNode;
}

const ChatListItem = React.memo(function ChatListItem({
  chat,
  isActive,
  isMenuOpen,
  presence,
  onSelect,
  onOpenMenu,
  renderMenu,
}: ChatListItemProps) {
  const isComposing = presence === "composing";
  const isRecording = presence === "recording";
  const isOnline = chat.online || presence === "available" || isComposing || isRecording;

  return (
    <div
      onClick={() => onSelect(chat.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenMenu(chat.id);
      }}
      className={`group relative w-full flex items-center gap-3 p-2.5 rounded-[18px] transition-all cursor-pointer select-none ${
        isActive
          ? "bg-[#22232e] border border-white/10 shadow-md"
          : "hover:bg-white/[0.04] border border-transparent"
      }`}
    >
      {/* Avatar rounded-[14px] */}
      <div className="relative shrink-0">
        {chat.avatar ? (
          <img
            src={chat.avatar}
            alt={chat.name}
            loading="lazy"
            decoding="async"
            className="w-11 h-11 rounded-[14px] object-cover shadow-sm"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
        ) : (
          <div
            className={`w-11 h-11 rounded-[14px] flex items-center justify-center font-bold text-xs ${getAvatarBadgeColor(
              chat.color
            )} shadow-sm`}
          >
            {chat.isGroup ? <Users className="w-5 h-5" /> : chat.initials}
          </div>
        )}
        {isOnline && (
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#16a34a] ring-2 ring-[#15161b]" />
        )}
      </div>

      {/* Info & Last Message */}
      <div className="flex-1 min-w-0 text-left">
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <h4 className="text-[13px] font-bold text-white truncate">
              {chat.name}
            </h4>
            {chat.isFavorite && (
              <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
            )}
            {chat.muted && <BellOff className="w-3 h-3 text-[#71717a] shrink-0" />}
            {chat.isBlocked && <Ban className="w-3 h-3 text-red-400 shrink-0" />}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {chat.unreadCount === 0 && (
              <CheckCheck className="w-3.5 h-3.5 text-[#6c5ce7] shrink-0" />
            )}
            <span className="text-[10.5px] text-[#71717a] font-medium">
              {chat.timestamp}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          {isComposing ? (
            <p className="text-xs text-[#4ade80] font-semibold truncate leading-tight">
              digitando...
            </p>
          ) : isRecording ? (
            <p className="text-xs text-[#4ade80] font-semibold truncate leading-tight flex items-center gap-1">
              <Mic className="w-3 h-3 shrink-0" />
              <span>Gravando áudio...</span>
            </p>
          ) : (
            <p className="text-xs text-[#a1a1aa] truncate leading-tight">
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
              <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-extrabold bg-[#f97316] text-white flex items-center justify-center shadow-sm">
                {chat.unreadCount}
              </span>
            )}
            {chat.pinned && (
              <Pin className="w-3.5 h-3.5 text-[#8b7cf6] rotate-45 shrink-0" />
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenMenu(chat.id, e);
              }}
              title="Opções da conversa"
              className="w-6 h-6 rounded-full hover:bg-white/15 text-[#a1a1aa] hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && renderMenu(chat, "right-3 top-12")}
    </div>
  );
});

// ─── 2. Memoized Message Bubble (Lavender Sent Bubble + Waveform Audio) ──────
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
}: MessageBubbleProps) {
  const isMe = msg.sender === "me";
  const mediaUrl =
    localMediaData ||
    (msg.id && !msg.id.startsWith("temp-")
      ? `/api/whatsapp/media?id=${encodeURIComponent(msg.id)}`
      : "");

  const quotedSender = msg.replyTo
    ? msg.replyTo.senderName || activeChatName || "Contato"
    : "";
  const isQuotedMe = quotedSender === "Você";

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
              className="w-7 h-7 rounded-[10px] object-cover shadow-sm"
            />
          ) : (
            <div
              className={`w-7 h-7 rounded-[10px] flex items-center justify-center font-bold text-[10px] ${getAvatarBadgeColor(
                activeChatColor
              )}`}
            >
              {activeChatInitials || activeChatName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      )}

      <div className="relative flex items-center gap-1.5 max-w-[82%] sm:max-w-[75%]">
        {/* Botão Responder (aparece à esquerda nas minhas mensagens) */}
        {isMe && (
          <button
            type="button"
            onClick={() => onReply(msg)}
            title="Responder mensagem"
            className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/15 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-opacity shrink-0 cursor-pointer"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>
        )}

        <div
          className={`px-4 py-3 shadow-md transition-all duration-300 ${
            isHighlighted
              ? "ring-2 ring-[#4ade80] bg-[#4ade80]/20 text-white rounded-[20px]"
              : isMe
              ? "bg-[#6c5ce7] text-white rounded-[20px] rounded-tr-md shadow-[#6c5ce7]/20"
              : "bg-[#22232c] border border-white/[0.06] text-white/95 rounded-[20px] rounded-tl-md"
          }`}
        >
          {/* Bloco de Citação dentro do balão */}
          {msg.replyTo && (
            <div
              onClick={() => onJumpToMessage(msg.replyTo?.id)}
              title={msg.replyTo.id ? "Ir para a mensagem original" : undefined}
              className={`bg-black/25 hover:bg-black/35 border-l-4 ${
                isQuotedMe ? "border-l-[#ffdcd5]" : "border-l-[#d8f3e5]"
              } rounded-xl px-3 py-2 mb-2 text-xs cursor-pointer transition-colors select-none`}
            >
              <p
                className={`font-bold text-[11.5px] leading-snug mb-0.5 ${
                  isQuotedMe ? "text-[#ffdcd5]" : "text-[#d8f3e5]"
                }`}
              >
                {quotedSender}
              </p>
              <p className="text-white/85 text-[12px] line-clamp-3 leading-snug">
                {msg.replyTo.text}
              </p>
            </div>
          )}

          {/* 1. Mídia: Imagem */}
          {msg.mediaType === "image" && mediaUrl && (
            <div className="mb-2">
              <img
                src={mediaUrl}
                alt={msg.text || "Imagem WhatsApp"}
                loading="lazy"
                decoding="async"
                className="max-w-[270px] sm:max-w-[300px] max-h-[320px] rounded-[18px] object-cover cursor-pointer border border-white/10 hover:opacity-95 transition-opacity"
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
            <div className="mb-2">
              <video
                controls
                preload="metadata"
                src={mediaUrl}
                className="max-w-[270px] sm:max-w-[300px] max-h-[320px] rounded-[18px] border border-white/10"
              />
            </div>
          )}

          {/* 4. Mídia: Documento */}
          {msg.mediaType === "document" && mediaUrl && (
            <div className="mb-2">
              <a
                href={mediaUrl}
                download={msg.fileName || "arquivo"}
                className="p-2.5 rounded-2xl bg-black/25 hover:bg-black/35 border border-white/10 flex items-center gap-2.5 text-xs text-white transition-colors"
              >
                <FileText className="w-4 h-4 text-[#ece8fd] shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{msg.fileName || "arquivo"}</p>
                  <span className="text-[10px] text-[#d8f3e5] flex items-center gap-1 mt-0.5">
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

          {/* Message Text */}
          {msg.text &&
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
              <p className="text-xs sm:text-[13.5px] leading-relaxed whitespace-pre-wrap select-text">
                {msg.text}
              </p>
            )}

          {/* Timestamp & Status Check */}
          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
              isMe ? "text-white/75" : "text-[#71717a]"
            }`}
          >
            <span>{msg.timestamp}</span>
            {isMe && (
              <span className="inline-flex items-center">
                {msg.status === "failed" ? (
                  <span className="text-red-200 font-bold" title={msg.errorText}>
                    ⚠️ Falha
                  </span>
                ) : msg.status === "pending" ? (
                  <Clock className="w-3 h-3 text-white/70" />
                ) : msg.status === "read" ? (
                  <CheckCheck className="w-3.5 h-3.5 text-[#7dd3fc]" />
                ) : msg.status === "delivered" ? (
                  <CheckCheck className="w-3.5 h-3.5 text-white/80" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-white/80" />
                )}
              </span>
            )}
          </div>
        </div>

        {/* Botão Responder (aparece à direita nas mensagens recebidas) */}
        {!isMe && (
          <button
            type="button"
            onClick={() => onReply(msg)}
            title="Responder mensagem"
            className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/15 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-opacity shrink-0 cursor-pointer"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
});

// ─── 3. Isolated Memoized Chat Input Footer (Dribbble Pill Bar) ──────────────
interface ChatInputFooterProps {
  activeChatName: string;
  isSending: boolean;
  replyingTo: WhatsAppMessage | null;
  onCancelReply: () => void;
  onSend: (text: string, attachment: AttachmentDraft | null) => void;
}

const ChatInputFooter = React.memo(function ChatInputFooter({
  activeChatName,
  isSending,
  replyingTo,
  onCancelReply,
  onSend,
}: ChatInputFooterProps) {
  const [inputText, setInputText] = useState("");
  const [selectedAttachment, setSelectedAttachment] = useState<AttachmentDraft | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (replyingTo) {
      textInputRef.current?.focus();
    }
  }, [replyingTo]);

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
    setInputText("");
    setSelectedAttachment(null);
    onSend(text, att);
  };

  return (
    <div className="p-3 sm:p-4 border-t border-white/[0.06] bg-[#15161b] shrink-0">
      {/* Barra de Reply acima do input */}
      {replyingTo && (
        <div
          className={`mb-2.5 px-3.5 py-2.5 rounded-2xl bg-[#1f2029] border border-white/10 border-l-4 ${
            replyingTo.sender === "me" ? "border-l-[#6c5ce7]" : "border-l-[#4ade80]"
          } flex items-center justify-between text-xs text-white`}
        >
          <div className="min-w-0 pr-3 flex-1">
            <p
              className={`font-bold text-[12px] leading-snug ${
                replyingTo.sender === "me" ? "text-[#a29bfe]" : "text-[#4ade80]"
              }`}
            >
              {replyingTo.sender === "me" ? "Você" : activeChatName}
            </p>
            <p className="text-[#d4d4d8] line-clamp-2 text-[12.5px] leading-snug mt-0.5">
              {replyingTo.text || "[Mídia]"}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            title="Cancelar resposta"
            className="w-6 h-6 rounded-full hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Attachment Preview Bar */}
      {selectedAttachment && (
        <div className="mb-2.5 px-3.5 py-2 rounded-2xl bg-[#1f2029] border border-white/10 flex items-center justify-between text-xs text-white max-w-md">
          <div className="flex items-center gap-2.5 truncate">
            {selectedAttachment.type === "image" && selectedAttachment.base64 ? (
              <img
                src={selectedAttachment.base64}
                alt={selectedAttachment.name}
                className="w-9 h-9 rounded-lg object-cover border border-white/10 shrink-0"
              />
            ) : (
              <Paperclip className="w-4 h-4 text-[#a29bfe] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-semibold truncate">{selectedAttachment.name}</p>
              <span className="text-[10.5px] text-[#71717a]">
                {selectedAttachment.size}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedAttachment(null)}
            className="hover:text-red-400 ml-3 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-[20px] bg-[#1f2029] border border-white/[0.08] focus-within:border-[#6c5ce7]/60 px-3 py-1.5 flex items-center gap-2 transition-colors"
      >
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Anexar imagem, áudio ou documento"
          className="w-9 h-9 rounded-full hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          className="hidden"
        />

        <input
          ref={textInputRef}
          type="text"
          placeholder="Escreva sua mensagem..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          className="flex-1 bg-transparent px-2 py-2 text-xs sm:text-sm text-white placeholder-[#71717a] outline-none"
        />

        <button
          type="submit"
          disabled={isSending || (!inputText.trim() && !selectedAttachment)}
          title="Enviar mensagem"
          className="w-9 h-9 rounded-full bg-[#6c5ce7] hover:bg-[#5b4bc4] text-white flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shrink-0 shadow-md shadow-[#6c5ce7]/25 cursor-pointer"
        >
          {isSending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" strokeWidth={2.3} />
          )}
        </button>
      </form>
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
  const [isResolvingChat, setIsResolvingChat] = useState(false);

  // Chats & Active chat state
  const [chats, setChats] = useState<WhatsAppChat[]>([]);
  const [customLists, setCustomLists] = useState<string[]>(["Leads Quentes", "Clientes"]);
  const [activeFilter, setActiveFilter] = useState<ChatFilterTab>("all");
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"list" | "chat">("list");
  const [showInfoPanel, setShowInfoPanel] = useState<boolean>(true);
  const [showRailListsPopover, setShowRailListsPopover] = useState<boolean>(false);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [visibleMsgLimit, setVisibleMsgLimit] = useState<number>(50);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSending, setIsSending] = useState(false);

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
  const prevChatIdRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(0);
  const activeChatIdRef = useRef<string | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const hasInitialSyncedRef = useRef<boolean>(false);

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
      online: !!c.online,
      isGroup: !!c.isGroup || c.id.endsWith("@g.us"),
      archived: Boolean(c.archived),
      pinned: Boolean(c.pinned),
      muted: Boolean(c.muted),
      muteEndTime: Number(c.muteEndTime) || 0,
      isFavorite: Boolean(c.isFavorite),
      isBlocked: Boolean(c.isBlocked),
      lists: Array.isArray(c.lists) ? c.lists : [],
    };
  }, []);

  // Fetch conversations
  const fetchChats = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/chats");
      if (res.ok) {
        const data = await res.json();
        const chatList: any[] = Array.isArray(data) ? data : data.chats || [];
        if (Array.isArray(data.customLists)) {
          setCustomLists(data.customLists);
        }
        const formattedChats: WhatsAppChat[] = chatList.map((c, i) => buildChatObject(c, i));

        setChats((prev) => {
          const manualChats = prev.filter(
            (p) => p._ts === -1 && !formattedChats.some((fc) => fc.id === p.id)
          );
          return [...manualChats, ...formattedChats];
        });

        setActiveChatId((current) => {
          if (!current) {
            const firstUnarchived = formattedChats.find((c) => !c.archived);
            return firstUnarchived ? firstUnarchived.id : formattedChats[0]?.id || null;
          }
          return current;
        });
      }
    } catch (err) {
      console.error("Erro ao carregar conversas:", err);
    }
  }, [buildChatObject]);

  // Fetch messages for active chat
  const fetchMessages = useCallback(async (chatId: string, showLoading = false) => {
    try {
      if (showLoading) {
        setLoadingMessages(true);
      }
      const res = await fetch(`/api/whatsapp/messages?chatId=${encodeURIComponent(chatId)}`);
      if (res.ok) {
        const data = await res.json();
        const msgList: WhatsAppMessage[] = Array.isArray(data) ? data : data.messages || [];
        setMessages(msgList);
      }
    } catch (err) {
      console.error("Erro ao carregar mensagens:", err);
    } finally {
      if (showLoading) {
        setLoadingMessages(false);
      }
    }
  }, []);

  // Real Force Sync Button handler (POST /api/whatsapp/sync)
  const handleForceSync = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setIsSyncing(true);
        const res = await fetch("/api/whatsapp/sync", { method: "POST" });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.chats)) {
            setChats(data.chats.map((c: any, i: number) => buildChatObject(c, i)));
          } else {
            await fetchChats();
          }
          if (Array.isArray(data.customLists)) {
            setCustomLists(data.customLists);
          }
          if (activeChatIdRef.current) {
            await fetchMessages(activeChatIdRef.current, false);
          }
        }
      } catch (err) {
        console.error("Erro ao sincronizar WhatsApp:", err);
      } finally {
        if (!silent) setIsSyncing(false);
      }
    },
    [buildChatObject, fetchChats, fetchMessages]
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
        if (action !== "assignList") {
          setOpenMenuChatId(null);
          setMenuSource(null);
          setActiveSubmenu(null);
        }
      }
    },
    [activeChatId, buildChatObject, fetchChats]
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
        body: JSON.stringify({ query: queryValue }),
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

  // Fetch dynamic real QR code via Baileys
  const fetchQrCode = useCallback(async () => {
    try {
      setLoadingQr(true);
      fetchChats();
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
          if (!qr || data.hasCachedChats) {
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
  }, [fetchChats]);

  // Initial QR / status check
  useEffect(() => {
    fetchQrCode();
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
    if (status === "connected" && !hasInitialSyncedRef.current) {
      hasInitialSyncedRef.current = true;
      handleForceSync(true);
    }
  }, [status, handleForceSync]);

  // Real-time Server-Sent Events (SSE) stream
  useEffect(() => {
    const es = new EventSource("/api/whatsapp/events");
    sseRef.current = es;

    es.onmessage = (event) => {
      try {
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
          if (chatId && message?.sender === "client") {
            setPresenceByChat((prev) => ({ ...prev, [chatId]: "available" }));
          }
          fetchChats();
        } else if (type === "message_status" && payload) {
          const { chatId, messageId, status: newStatus } = payload;
          if (chatId === activeChatIdRef.current && messageId && newStatus) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, status: newStatus } : m))
            );
          }
        } else if (type === "presence" && payload) {
          const { chatId, presence } = payload;
          if (!chatId) return;
          setPresenceByChat((prev) => ({ ...prev, [chatId]: presence }));

          if (presenceTimersRef.current[chatId]) {
            clearTimeout(presenceTimersRef.current[chatId]);
          }
          if (presence === "composing" || presence === "recording") {
            presenceTimersRef.current[chatId] = setTimeout(() => {
              setPresenceByChat((prev) => ({
                ...prev,
                [chatId]: prev[chatId] === presence ? "available" : prev[chatId],
              }));
            }, 6000);
          }
        } else if (type === "history_sync") {
          if (activeChatIdRef.current) {
            skipNextBottomScrollRef.current = true;
            fetchMessages(activeChatIdRef.current, false);
          }
          fetchChats();
        } else if (type === "chats_update") {
          fetchChats();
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

  // Poll status every 2 seconds ONLY when not connected
  useEffect(() => {
    if (status === "connected") return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/whatsapp/status");
        if (res.ok) {
          const data = await res.json();
          const qr = data.qr || data.qrCode;
          if (qr) {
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
            if (!qr || data.hasCachedChats) {
              fetchChats();
            }
          }
        }
      } catch {}
    }, 2000);

    return () => clearInterval(interval);
  }, [status, qrCode, fetchChats]);

  // Load messages when user switches active chat
  useEffect(() => {
    setVisibleMsgLimit(50);
    setReplyingTo(null);
    if (activeChatId && isSessionActive) {
      fetchMessages(activeChatId, true);
      const openedChat = chats.find((c) => c.id === activeChatId);
      if (openedChat && openedChat.unreadCount > 0) {
        executeChatAction(activeChatId, "markRead");
      }
    }
  }, [activeChatId, isSessionActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lightweight fallback every 15s ONLY if SSE stream dropped
  useEffect(() => {
    if (status !== "connected") return;

    const interval = setInterval(() => {
      if (!sseRef.current || sseRef.current.readyState !== 1) {
        fetchChats();
        if (activeChatId) {
          fetchMessages(activeChatId, false);
        }
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [status, activeChatId, fetchChats, fetchMessages]);

  // Scroll to bottom ONLY when a new message arrives at the end or activeChatId changes
  useEffect(() => {
    const chatChanged = prevChatIdRef.current !== activeChatId;
    const countIncreased = messages.length > prevMsgCountRef.current;

    if (skipNextBottomScrollRef.current && !chatChanged) {
      skipNextBottomScrollRef.current = false;
      prevMsgCountRef.current = messages.length;
      return;
    }

    if (chatChanged || countIncreased) {
      messagesEndRef.current?.scrollIntoView({
        behavior: chatChanged ? "auto" : "smooth",
      });
    }

    prevChatIdRef.current = activeChatId;
    prevMsgCountRef.current = messages.length;
  }, [messages.length, activeChatId]);

  const activePresence = activeChatId ? presenceByChat[activeChatId] : undefined;
  useEffect(() => {
    if (activePresence === "composing" || activePresence === "recording") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activePresence]);

  // Disconnect session
  const handleDisconnect = async () => {
    if (!confirm("Deseja realmente desconectar a sessão do WhatsApp?")) return;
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
      fetchQrCode();
    } catch (err) {
      console.error("Erro ao desconectar:", err);
    } finally {
      setIsDisconnecting(false);
    }
  };

  // Send message (called from isolated ChatInputFooter)
  const handleSendFromFooter = useCallback(
    async (textToSend: string, currentAttachment: AttachmentDraft | null) => {
      if (!activeChatId) return;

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
        status: "pending",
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
    }

    const q = searchQuery.toLowerCase().trim();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q) ||
        (cleanSearchDigits.length >= 3 && matchesPhoneSearch(c.number, cleanSearchDigits))
    );
  }, [chats, activeFilter, searchQuery, cleanSearchDigits]);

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

  const handleSelectChat = useCallback((chatId: string) => {
    setActiveChatId(chatId);
    setMobileView("chat");
  }, []);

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

  // Render the dropdown action menu for a target chat
  const renderChatActionsMenu = useCallback(
    (chat: WhatsAppChat, positionClass: string) => (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute ${positionClass} w-60 bg-[#18191e] border border-white/15 rounded-2xl shadow-2xl py-1.5 z-50 text-xs text-white select-none`}
      >
        {/* 1. Marcar como lida / não lida */}
        <button
          type="button"
          onClick={() =>
            executeChatAction(chat.id, chat.unreadCount > 0 ? "markRead" : "markUnread")
          }
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/[0.07] text-left transition-colors cursor-pointer"
        >
          {chat.unreadCount > 0 ? (
            <>
              <MailOpen className="w-3.5 h-3.5 text-pastel-mint-accent" />
              <span>Marcar como lida</span>
            </>
          ) : (
            <>
              <Mail className="w-3.5 h-3.5 text-pastel-ice-accent" />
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
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/[0.07] text-left transition-colors cursor-pointer"
        >
          {chat.archived ? (
            <>
              <ArchiveRestore className="w-3.5 h-3.5 text-pastel-amber-accent" />
              <span>Desarquivar conversa</span>
            </>
          ) : (
            <>
              <Archive className="w-3.5 h-3.5 text-[#a1a1aa]" />
              <span>Arquivar conversa</span>
            </>
          )}
        </button>

        {/* 3. Favoritar / Desfavoritar */}
        <button
          type="button"
          onClick={() => executeChatAction(chat.id, "toggleFavorite")}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/[0.07] text-left transition-colors cursor-pointer"
        >
          <Star
            className={`w-3.5 h-3.5 ${
              chat.isFavorite ? "text-amber-400 fill-amber-400" : "text-[#a1a1aa]"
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
            className="w-full flex items-center justify-between px-3.5 py-2 hover:bg-white/[0.07] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              {chat.muted ? (
                <>
                  <Bell className="w-3.5 h-3.5 text-pastel-mint-accent" />
                  <span>Reativar notificações</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 text-[#a1a1aa]" />
                  <span>Silenciar notificações</span>
                </>
              )}
            </div>
            {!chat.muted && <ChevronRight className="w-3.5 h-3.5 text-[#71717a]" />}
          </button>

          {activeSubmenu === "mute" && !chat.muted && (
            <div className="mx-2 my-1 p-1.5 rounded-xl bg-[#131316] border border-white/10 space-y-0.5">
              <button
                type="button"
                onClick={() =>
                  executeChatAction(chat.id, "mute", { durationMs: 8 * 60 * 60 * 1000 })
                }
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] text-left text-[11px]"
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
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] text-left text-[11px]"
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
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] text-left text-[11px]"
              >
                Sempre
              </button>
            </div>
          )}
        </div>

        {/* 5. Adicionar à Lista (Submenu) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setActiveSubmenu(activeSubmenu === "lists" ? null : "lists")}
            className="w-full flex items-center justify-between px-3.5 py-2 hover:bg-white/[0.07] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <FolderPlus className="w-3.5 h-3.5 text-pastel-lavender-accent" />
              <span>Adicionar à Lista</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[#71717a]" />
          </button>

          {activeSubmenu === "lists" && (
            <div className="mx-2 my-1 p-2 rounded-xl bg-[#131316] border border-white/10 space-y-1.5">
              {customLists.map((listName) => {
                const inList = chat.lists?.includes(listName);
                return (
                  <button
                    key={listName}
                    type="button"
                    onClick={() =>
                      executeChatAction(chat.id, "assignList", { listName })
                    }
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] text-left text-[11px]"
                  >
                    <span className="truncate">{listName}</span>
                    {inList && <Check className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />}
                  </button>
                );
              })}
              <div className="flex items-center gap-1 pt-1 border-t border-white/10">
                <input
                  type="text"
                  placeholder="Nova lista..."
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  className="flex-1 bg-[#18191e] border border-white/10 rounded-full px-2.5 py-1 text-[11px] text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newListName.trim()) return;
                    executeChatAction(chat.id, "assignList", {
                      listName: newListName.trim(),
                    });
                    setNewListName("");
                  }}
                  className="px-2.5 py-1 rounded-full bg-[#d8f3e5] text-[#14532d] font-bold text-[10px]"
                >
                  +
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="my-1 border-t border-white/[0.07]" />

        {/* 6. Limpar conversa */}
        <button
          type="button"
          onClick={() => {
            if (confirm(`Deseja limpar todas as mensagens da conversa com ${chat.name}?`)) {
              executeChatAction(chat.id, "clear");
            }
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-white/[0.07] text-left text-[#d4d4d8] transition-colors cursor-pointer"
        >
          <Eraser className="w-3.5 h-3.5 text-[#a1a1aa]" />
          <span>Limpar conversa</span>
        </button>

        {/* 7. Apagar conversa */}
        <button
          type="button"
          onClick={() => {
            if (confirm(`Deseja apagar a conversa com ${chat.name}?`)) {
              executeChatAction(chat.id, "delete");
            }
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-red-500/15 text-left text-red-300 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5 text-red-400" />
          <span>Apagar conversa</span>
        </button>

        {/* 8. Bloquear / Desbloquear contato */}
        {!chat.isGroup && (
          <button
            type="button"
            onClick={() => {
              const act = chat.isBlocked ? "unblock" : "block";
              if (
                confirm(
                  chat.isBlocked
                    ? `Desbloquear ${chat.name}?`
                    : `Deseja bloquear o contato ${chat.name}?`
                )
              ) {
                executeChatAction(chat.id, act);
              }
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-red-500/20 text-left text-[#ff8b7b] font-semibold transition-colors cursor-pointer"
          >
            <Ban className="w-3.5 h-3.5 text-[#ff8b7b]" />
            <span>{chat.isBlocked ? "Desbloquear contato" : "Bloquear contato"}</span>
          </button>
        )}
      </div>
    ),
    [activeSubmenu, customLists, executeChatAction, newListName]
  );

  // Render "+ Nova Conversa" Popover/Modal content
  const renderNewChatPopover = () =>
    showNewChatModal && (
      <div className="mx-3 mt-2 mb-2 p-3.5 rounded-[22px] bg-[#131316] border border-white/15 shadow-2xl space-y-3 z-30">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <UserPlus className="w-3.5 h-3.5 text-[#a29bfe]" />
            <span>Nova Conversa</span>
          </span>
          <button
            type="button"
            onClick={() => setShowNewChatModal(false)}
            className="w-6 h-6 rounded-full bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Digite um número (ex: 66999235004) ou nome..."
            value={newChatQuery}
            onChange={(e) => setNewChatQuery(e.target.value)}
            autoFocus
            className="w-full bg-[#1f2029] border border-white/10 focus:border-[#6c5ce7] rounded-2xl pl-8 pr-3 py-2 text-xs text-white placeholder-[#71717a] outline-none"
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
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#6c5ce7]/20 hover:bg-[#6c5ce7]/30 border border-[#6c5ce7]/40 text-xs text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center gap-2 truncate">
              {isResolvingChat ? (
                <Loader2 className="w-3.5 h-3.5 text-[#a29bfe] animate-spin shrink-0" />
              ) : (
                <Phone className="w-3.5 h-3.5 text-[#a29bfe] shrink-0" />
              )}
              <span className="font-semibold truncate">
                {isResolvingChat
                  ? "Localizando conversa..."
                  : `Abrir conversa com +${cleanTypedNumber}`}
              </span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#6c5ce7] text-white">
              Abrir
            </span>
          </button>
        )}

        <div className="max-h-48 overflow-y-auto space-y-1 pr-1 no-scrollbar">
          {loadingContacts ? (
            <div className="py-4 text-center text-xs text-[#71717a] flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Carregando agenda...</span>
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-[#71717a]">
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
                className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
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
                  <p className="text-xs font-bold text-white truncate">{ct.name}</p>
                  <p className="text-[10px] text-[#71717a] truncate">{ct.number}</p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    );

  return (
    <div className="animate-fade-in select-none">
      {/* ---------------------------------------------------- */}
      {/* 1. ESTADO DESCONECTADO (TELA DE CONEXÃO COM QR)      */}
      {/* ---------------------------------------------------- */}
      {!loadingStatus && !isSessionActive && (
        <div className="pt-4 sm:pt-8 pb-12">
          <div className="bg-[#18191e] border border-white/10 rounded-[32px] p-8 sm:p-12 max-w-md mx-auto text-center shadow-2xl relative overflow-hidden">
            <div className="relative mb-5 mx-auto w-16 h-16 rounded-2xl bg-[#6c5ce7]/15 border border-[#6c5ce7]/30 flex items-center justify-center text-white shadow-inner">
              <MessageCircle className="w-8 h-8 text-[#a29bfe]" strokeWidth={1.8} />
            </div>

            <h2 className="text-2xl font-extrabold text-white tracking-tight">
              Conecte seu WhatsApp
            </h2>
            <p className="text-xs sm:text-sm text-[#a1a1aa] mt-2 leading-relaxed">
              Escaneie o código QR oficial do WhatsApp Web para sincronizar seus contatos e conversas em tempo real.
            </p>

            <div className="my-7 p-4 bg-white rounded-[24px] shadow-xl inline-block border-4 border-white/10 min-w-[280px] min-h-[280px]">
              {loadingQr ? (
                <div className="w-64 h-64 flex flex-col items-center justify-center gap-3 text-zinc-600">
                  <Loader2 className="w-8 h-8 animate-spin text-[#6c5ce7]" />
                  <span className="text-xs font-medium">Iniciando sessão WhatsApp...</span>
                </div>
              ) : qrCode ? (
                <img
                  src={qrCode}
                  alt="QR Code WhatsApp Oficial"
                  className="w-64 h-64 object-contain rounded-[14px]"
                />
              ) : (
                <div className="w-64 h-64 flex flex-col items-center justify-center gap-3 text-zinc-600">
                  <Loader2 className="w-6 h-6 animate-spin text-[#6c5ce7]" />
                  <p className="text-xs font-medium">Aguardando geração do QR Code...</p>
                </div>
              )}
            </div>

            <div className="text-left bg-[#131316] border border-white/[0.06] rounded-[22px] p-4 text-xs space-y-2 text-[#d4d4d8]">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#6c5ce7] text-white font-bold text-[10.5px] flex items-center justify-center shrink-0">
                  1
                </span>
                <span>Abra o WhatsApp no seu celular</span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#6c5ce7] text-white font-bold text-[10.5px] flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Toque em <strong>Configurações</strong> ou <strong>Menu</strong> e selecione{" "}
                  <strong>Aparelhos Conectados</strong>
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#6c5ce7] text-white font-bold text-[10.5px] flex items-center justify-center shrink-0">
                  3
                </span>
                <span>Aponte a câmera para este QR Code</span>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={fetchQrCode}
                disabled={loadingQr}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-[#6c5ce7] hover:bg-[#5b4bc4] text-white font-bold text-xs sm:text-sm transition-colors shadow-md cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loadingQr ? "animate-spin" : ""}`} />
                <span>{loadingQr ? "Atualizando..." : "Recarregar QR Code"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* 2. ESTADO CONECTADO (DRIBBBLE DESKTOP + MOBILE APP)  */}
      {/* ---------------------------------------------------- */}
      {isSessionActive && (
        <div className="h-[calc(100dvh-150px)] lg:h-[calc(100dvh-120px)] min-h-[540px] lg:min-h-[580px] rounded-[24px] lg:rounded-[28px] bg-[#131316] border border-white/[0.08] overflow-hidden flex shadow-2xl relative">
          {/* ==================================================== */}
          {/* A. RAIL VERTICAL DE PASTAS (DESKTOP >= 1024px)       */}
          {/* ==================================================== */}
          <aside className="hidden lg:flex w-[76px] shrink-0 bg-[#0e0e11] border-r border-white/[0.06] flex-col items-center justify-between py-4 z-20">
            <div className="flex flex-col items-center gap-2.5 w-full px-2">
              {/* Brand / Status Icon */}
              <div
                title={
                  isReconnecting
                    ? "Reconectando ao WhatsApp..."
                    : profile
                    ? `Conectado: ${profile.number} (${profile.name})`
                    : "WhatsApp Online"
                }
                className="w-11 h-11 rounded-2xl bg-[#18191e] border border-white/10 flex items-center justify-center mb-2 relative shadow-md"
              >
                <MessageCircle className="w-5 h-5 text-[#a29bfe]" strokeWidth={2.2} />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-[#0e0e11] ${
                    isReconnecting ? "bg-amber-400 animate-ping" : "bg-[#16a34a]"
                  }`}
                />
              </div>

              {/* 1. Todas */}
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  activeFilter === "all"
                    ? "bg-[#22232e] text-white shadow-sm"
                    : "text-[#71717a] hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span className="text-[10px] font-bold">Todas</span>
                {counts.totalUnreadSum > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#f97316] text-white font-extrabold text-[9px] flex items-center justify-center shadow">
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
                    ? "bg-[#22232e] text-white shadow-sm"
                    : "text-[#71717a] hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Inbox className="w-4 h-4" />
                <span className="text-[10px] font-bold">Não lidas</span>
                {counts.unread > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#4ade80] text-[#052e16] font-extrabold text-[9px] flex items-center justify-center">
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
                    ? "bg-[#22232e] text-amber-300 shadow-sm"
                    : "text-[#71717a] hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Star className="w-4 h-4" />
                <span className="text-[10px] font-bold">Favoritos</span>
                {counts.favorites > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400/20 text-amber-300 font-extrabold text-[9px] flex items-center justify-center">
                    {counts.favorites}
                  </span>
                )}
              </button>

              {/* 4. Listas (Popover) */}
              <div className="relative w-full">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowRailListsPopover((prev) => !prev);
                  }}
                  className={`relative w-full py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    activeFilter.startsWith("list:")
                      ? "bg-[#22232e] text-[#a29bfe] shadow-sm"
                      : "text-[#71717a] hover:text-white hover:bg-white/[0.04]"
                  }`}
                >
                  <FolderKanban className="w-4 h-4" />
                  <span className="text-[10px] font-bold truncate max-w-[60px]">
                    {activeFilter.startsWith("list:")
                      ? activeFilter.slice(5)
                      : "Listas"}
                  </span>
                </button>

                {showRailListsPopover && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-16 top-0 w-48 bg-[#18191e] border border-white/15 rounded-2xl shadow-2xl p-2 z-50 space-y-1"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#71717a] px-2 py-1">
                      Filtrar por Lista
                    </p>
                    {customLists.map((listName) => {
                      const key: ChatFilterTab = `list:${listName}`;
                      const isSel = activeFilter === key;
                      return (
                        <button
                          key={listName}
                          type="button"
                          onClick={() => {
                            setActiveFilter(key);
                            setShowRailListsPopover(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            isSel
                              ? "bg-[#6c5ce7] text-white"
                              : "text-[#d4d4d8] hover:bg-white/[0.06]"
                          }`}
                        >
                          <span className="truncate">{listName}</span>
                          {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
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
                    ? "bg-[#22232e] text-white shadow-sm"
                    : "text-[#71717a] hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <Archive className="w-4 h-4" />
                <span className="text-[10px] font-bold">Arquivo</span>
                {counts.archived > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-white/15 text-white font-bold text-[9px] flex items-center justify-center">
                    {counts.archived}
                  </span>
                )}
              </button>
            </div>

            {/* Rodapé da Rail: Status Online + Botão Desconectar */}
            <div className="flex flex-col items-center gap-3 w-full px-2">
              <div
                title={
                  profile
                    ? `Conectado: ${profile.number} (${profile.name})`
                    : "Sessão ativa"
                }
                className="flex flex-col items-center gap-1 text-[10px] text-[#a1a1aa]"
              >
                <span className="relative flex h-2.5 w-2.5">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      isReconnecting ? "bg-amber-400" : "bg-[#4ade80]"
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                      isReconnecting ? "bg-amber-500" : "bg-[#16a34a]"
                    }`}
                  />
                </span>
                <span className="text-[9px] font-semibold text-[#71717a] truncate max-w-[64px]">
                  {isReconnecting ? "Sync..." : profile?.number?.slice(-4) || "Online"}
                </span>
              </div>

              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isDisconnecting}
                title="Desconectar WhatsApp"
                className="w-full py-2.5 rounded-2xl text-[#71717a] hover:text-red-400 hover:bg-red-500/10 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="text-[9.5px] font-bold">Sair</span>
              </button>
            </div>
          </aside>

          {/* ==================================================== */}
          {/* B. COLUNA DE CONVERSAS (DESKTOP + MOBILE TELA 1)     */}
          {/* ==================================================== */}
          <div
            className={`${
              mobileView === "chat" && activeChat ? "hidden lg:flex" : "flex"
            } w-full lg:w-[320px] xl:w-[340px] shrink-0 bg-[#15161b] border-r border-white/[0.06] flex-col h-full min-h-0 overflow-hidden`}
          >
            {/* ── MOBILE HEADER ("Mensagens" + Botões quadrados arredondados) ── */}
            <div className="lg:hidden px-4 pt-4 pb-2 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-extrabold text-white tracking-tight">
                  Mensagens
                </h1>
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isReconnecting ? "bg-amber-400 animate-ping" : "bg-[#16a34a]"
                  }`}
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleForceSync(false)}
                  disabled={isSyncing}
                  title="Sincronizar"
                  className="w-10 h-10 rounded-2xl bg-[#18191e] border border-white/[0.08] text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${
                      isSyncing ? "animate-spin text-[#4ade80]" : ""
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewChatModal}
                  title="Nova Conversa"
                  className="w-10 h-10 rounded-2xl bg-[#6c5ce7] text-white flex items-center justify-center shadow-md shadow-[#6c5ce7]/25 cursor-pointer"
                >
                  <SquarePen className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={isDisconnecting}
                  title="Desconectar WhatsApp"
                  className="w-10 h-10 rounded-2xl bg-[#18191e] border border-white/[0.08] text-[#71717a] hover:text-red-400 flex items-center justify-center cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* ── MOBILE: CARROSSEL HORIZONTAL DE CONTATOS RÁPIDOS ── */}
            {quickCarouselChats.length > 0 && (
              <div className="lg:hidden px-4 py-2 flex items-center gap-3 overflow-x-auto no-scrollbar shrink-0">
                {quickCarouselChats.map((c) => {
                  const pres = presenceByChat[c.id];
                  const isOn =
                    c.online ||
                    pres === "available" ||
                    pres === "composing" ||
                    pres === "recording";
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
                            className="w-14 h-14 rounded-[18px] object-cover border border-white/10 shadow-md group-active:scale-95 transition-transform"
                          />
                        ) : (
                          <div
                            className={`w-14 h-14 rounded-[18px] flex items-center justify-center font-bold text-sm ${getAvatarBadgeColor(
                              c.color
                            )} shadow-md`}
                          >
                            {c.isGroup ? <Users className="w-5 h-5" /> : c.initials}
                          </div>
                        )}
                        {isOn && (
                          <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#16a34a] ring-2 ring-[#15161b]" />
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-[#d4d4d8] max-w-[58px] truncate">
                        {firstName}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* ── TOPO DA COLUNA (BUSCA PILL + NOVA CONVERSA + SYNC) ── */}
            <div className="p-3 pb-2 flex items-center gap-2 shrink-0">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#71717a] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Buscar ou iniciar conversa..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-[#1f2029] border border-white/[0.06] focus:border-[#6c5ce7]/60 rounded-2xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#71717a] outline-none transition-colors"
                />
              </div>

              <button
                type="button"
                onClick={handleOpenNewChatModal}
                title="Iniciar nova conversa"
                className="hidden lg:flex w-9 h-9 rounded-2xl bg-[#6c5ce7] hover:bg-[#5b4bc4] text-white items-center justify-center transition-colors shadow-sm cursor-pointer shrink-0"
              >
                <SquarePen className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleForceSync(false)}
                disabled={isSyncing}
                title="Sincronizar contatos, grupos e fotos"
                className="hidden lg:flex w-9 h-9 rounded-2xl bg-[#1f2029] hover:bg-white/10 text-[#a1a1aa] hover:text-white items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isSyncing ? "animate-spin text-[#4ade80]" : ""
                  }`}
                />
              </button>
            </div>

            {/* Modal / Popover de "+ Nova Conversa" */}
            {renderNewChatPopover()}

            {/* Botão inteligente quando digita um telefone na busca geral */}
            {cleanSearchDigits.length >= 8 && (
              <div className="px-3 mb-2">
                <button
                  type="button"
                  disabled={isResolvingChat}
                  onClick={() =>
                    handleStartConversation({
                      number: cleanSearchDigits,
                    })
                  }
                  className="w-full flex items-center justify-between px-3.5 py-2 rounded-2xl bg-[#6c5ce7]/20 hover:bg-[#6c5ce7]/30 border border-[#6c5ce7]/40 text-xs text-white transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 truncate">
                    {isResolvingChat ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#a29bfe] animate-spin shrink-0" />
                    ) : (
                      <Phone className="w-3.5 h-3.5 text-[#a29bfe] shrink-0" />
                    )}
                    <span className="font-semibold truncate">
                      {isResolvingChat
                        ? "Buscando contato no WhatsApp..."
                        : `Abrir conversa com +${cleanSearchDigits}`}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#6c5ce7] text-white">
                    Abrir
                  </span>
                </button>
              </div>
            )}

            {/* Pills de Filtro (Sempre visíveis no Mobile e como apoio rápido) */}
            <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <button
                type="button"
                onClick={() => setActiveFilter("all")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  activeFilter === "all"
                    ? "bg-[#6c5ce7] text-white shadow-sm"
                    : "bg-[#1f2029] text-[#a1a1aa] hover:text-white"
                }`}
              >
                Todas ({counts.all})
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter("unread")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                  activeFilter === "unread"
                    ? "bg-[#d8f3e5] text-[#14532d]"
                    : "bg-[#1f2029] text-[#a1a1aa] hover:text-white"
                }`}
              >
                <span>Não lidas</span>
                {counts.unread > 0 && (
                  <span className="px-1.5 rounded-full text-[10px] bg-black/20">
                    {counts.unread}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveFilter("favorites")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                  activeFilter === "favorites"
                    ? "bg-[#ffe9a8] text-[#78350f]"
                    : "bg-[#1f2029] text-[#a1a1aa] hover:text-white"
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
                    ? "bg-[#ece8fd] text-[#4c1d95]"
                    : "bg-[#1f2029] text-[#a1a1aa] hover:text-white"
                }`}
              >
                <Archive className="w-3 h-3" />
                <span>Arquivadas</span>
              </button>
            </div>

            {/* ── LISTA ROLÁVEL (INCLUI SEÇÃO "FIXADAS" 2-COLUNAS NO MOBILE) ── */}
            <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-4 space-y-1 no-scrollbar">
              {/* Mobile Pinned Chats Grid (2 colunas de cards visuais altos estilo Dribbble) */}
              {pinnedOrFavChats.length > 0 &&
                activeFilter === "all" &&
                !searchQuery.trim() && (
                  <div className="lg:hidden px-1.5 pt-1 pb-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#a1a1aa]">
                      <Pin className="w-3.5 h-3.5 text-[#a29bfe] rotate-45" />
                      <span>Fixadas & Favoritas</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {pinnedOrFavChats.slice(0, 2).map((pChat) => {
                        const pres = presenceByChat[pChat.id];
                        const isOn =
                          pChat.online ||
                          pres === "available" ||
                          pres === "composing" ||
                          pres === "recording";

                        return (
                          <div
                            key={`pinned-card-${pChat.id}`}
                            onClick={() => handleSelectChat(pChat.id)}
                            className={`h-40 rounded-[24px] relative overflow-hidden cursor-pointer border border-white/10 shadow-lg bg-gradient-to-b ${getPinnedCardGradient(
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
                              <div className="absolute inset-0 flex items-center justify-center text-3xl font-extrabold text-white/30">
                                {pChat.initials}
                              </div>
                            )}

                            {/* Gradiente escuro na base */}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />

                            {/* Topo do card: Badge de Não Lidas ou Check + Online dot */}
                            <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                              {pChat.unreadCount > 0 ? (
                                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#131316]/90 text-white font-extrabold text-[10px] flex items-center justify-center shadow">
                                  {pChat.unreadCount}
                                </span>
                              ) : (
                                <span className="w-6 h-6 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center">
                                  <CheckCheck className="w-3.5 h-3.5 text-[#4ade80]" />
                                </span>
                              )}

                              {isOn && (
                                <span className="w-3 h-3 rounded-full bg-[#16a34a] ring-2 ring-black/60" />
                              )}
                            </div>

                            {/* Base do card: Nome + Prévia */}
                            <div className="absolute bottom-3 left-3 right-3 text-left">
                              <h4 className="text-xs font-extrabold text-white truncate">
                                {pChat.name}
                              </h4>
                              <p className="text-[10.5px] text-white/75 truncate mt-0.5">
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

              {/* Label "Todas as conversas" no mobile */}
              <div className="lg:hidden px-1.5 pt-1 pb-1 flex items-center justify-between text-xs font-bold text-[#a1a1aa]">
                <span className="flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#a29bfe]" />
                  <span>Todas as conversas</span>
                </span>
                <span className="text-[11px] text-[#71717a]">{filteredChats.length}</span>
              </div>

              {filteredChats.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#71717a]">
                  {activeFilter === "archived"
                    ? "Nenhuma conversa arquivada."
                    : activeFilter === "favorites"
                    ? "Nenhuma conversa favoritada."
                    : activeFilter === "unread"
                    ? "Nenhuma conversa não lida."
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
                    onSelect={handleSelectChat}
                    onOpenMenu={handleOpenListMenu}
                    renderMenu={renderChatActionsMenu}
                  />
                ))
              )}
            </div>
          </div>

          {/* ==================================================== */}
          {/* C. ÁREA CENTRAL DO CHAT (DESKTOP + MOBILE TELA 2)    */}
          {/* ==================================================== */}
          <div
            className={`${
              mobileView === "list" || !activeChat ? "hidden lg:flex" : "flex"
            } flex-1 flex-col min-w-0 min-h-0 h-full bg-[#18191e] overflow-hidden`}
          >
            {activeChat ? (
              <>
                {/* Header Limpo do Chat */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/[0.06] flex items-center justify-between bg-[#15161b]/80 backdrop-blur-md relative shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Botão ← Voltar no Mobile */}
                    <button
                      type="button"
                      onClick={() => setMobileView("list")}
                      title="Voltar para conversas"
                      className="lg:hidden w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/10 text-white flex items-center justify-center shrink-0 cursor-pointer"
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
                          className="w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] object-cover shadow-sm"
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
                      {(activeChat.online ||
                        activePresence === "available" ||
                        activePresence === "composing" ||
                        activePresence === "recording") && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#16a34a] ring-2 ring-[#15161b]" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm sm:text-lg font-bold text-white tracking-tight leading-snug truncate">
                          {activeChat.name}
                        </h3>
                        {activeChat.isFavorite && (
                          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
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
                      <p className="text-[11px] sm:text-xs text-[#a1a1aa] flex items-center gap-1.5 mt-0.5 truncate">
                        {activePresence === "composing" ? (
                          <span className="text-[#4ade80] font-semibold animate-pulse">
                            digitando...
                          </span>
                        ) : activePresence === "recording" ? (
                          <span className="text-[#4ade80] font-semibold animate-pulse">
                            gravando áudio...
                          </span>
                        ) : activePresence === "available" || activeChat.online ? (
                          <span className="text-[#4ade80] font-semibold">Online</span>
                        ) : (
                          <span className="text-[#a29bfe] font-medium">
                            {activeChat.isGroup ? "Grupo do WhatsApp" : "WhatsApp"}
                          </span>
                        )}
                        <span>·</span>
                        <span className="text-[#71717a] truncate">{activeChat.number}</span>
                      </p>
                    </div>
                  </div>

                  {/* Botões Circulares Minimalistas à Direita */}
                  <div className="flex items-center gap-2 relative shrink-0">
                    <button
                      type="button"
                      onClick={() => executeChatAction(activeChat.id, "toggleFavorite")}
                      title={
                        activeChat.isFavorite
                          ? "Remover dos Favoritos"
                          : "Adicionar aos Favoritos"
                      }
                      className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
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
                          ? "bg-[#6c5ce7] text-white"
                          : "bg-white/[0.05] hover:bg-white/10 text-white"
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
                      className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openMenuChatId === activeChat.id &&
                      menuSource === "header" &&
                      renderChatActionsMenu(activeChat, "right-0 top-11")}
                  </div>
                </div>

                {/* Área de Mensagens */}
                <div
                  className="flex-1 min-h-0 px-4 sm:px-6 py-5 overflow-y-auto space-y-3.5 bg-[#18191e] no-scrollbar"
                  style={{
                    backgroundImage: `radial-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px)`,
                    backgroundSize: "26px 26px",
                  }}
                >
                  <div className="text-center my-1">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[10.5px] text-[#71717a] bg-[#131316] border border-white/[0.06]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#a29bfe]" />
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
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-white bg-white/[0.06] hover:bg-white/12 border border-white/10 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {loadingOlderHistory ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#a29bfe]" />
                        ) : (
                          <History className="w-3.5 h-3.5 text-[#a29bfe]" />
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
                    <div className="flex items-center justify-center py-12 text-zinc-500 gap-2 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin text-[#a29bfe]" />
                      <span>Carregando histórico...</span>
                    </div>
                  ) : visibleMessages.length === 0 ? (
                    <div className="text-center py-12 text-xs text-[#71717a]">
                      Nenhuma mensagem registrada nesta conversa. Envie uma mensagem abaixo para iniciar!
                    </div>
                  ) : (
                    visibleMessages.map((msg) => (
                      <MessageBubble
                        key={msg.id}
                        msg={msg}
                        activeChatName={activeChat.name}
                        activeChatAvatar={activeChat.avatar}
                        activeChatInitials={activeChat.initials}
                        activeChatColor={activeChat.color}
                        localMediaData={loadedMedia[msg.id]}
                        isHighlighted={highlightedMsgId === msg.id}
                        onReply={setReplyingTo}
                        onJumpToMessage={handleJumpToMessage}
                      />
                    ))
                  )}

                  {/* Balão Animado de "Digitando..." / "Gravando áudio..." */}
                  {(activePresence === "composing" || activePresence === "recording") && (
                    <div className="flex items-end gap-2.5">
                      {activeChat.avatar ? (
                        <img
                          src={activeChat.avatar}
                          alt={activeChat.name}
                          className="w-7 h-7 rounded-[10px] object-cover shrink-0"
                        />
                      ) : (
                        <div
                          className={`w-7 h-7 rounded-[10px] flex items-center justify-center font-bold text-[10px] ${getAvatarBadgeColor(
                            activeChat.color
                          )}`}
                        >
                          {activeChat.initials}
                        </div>
                      )}
                      <div className="bg-[#22232c] border border-white/[0.06] rounded-[20px] rounded-tl-md px-4 py-3 shadow-md flex items-center gap-2">
                        <div className="flex items-center gap-1">
                          <span
                            className="w-2 h-2 rounded-full bg-[#4ade80] animate-bounce"
                            style={{ animationDelay: "0ms" }}
                          />
                          <span
                            className="w-2 h-2 rounded-full bg-[#4ade80] animate-bounce"
                            style={{ animationDelay: "150ms" }}
                          />
                          <span
                            className="w-2 h-2 rounded-full bg-[#4ade80] animate-bounce"
                            style={{ animationDelay: "300ms" }}
                          />
                        </div>
                        {activePresence === "recording" && (
                          <span className="text-[11px] text-[#a1a1aa] ml-1">
                            gravando áudio...
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Footer de Envio Isolado e Memoizado */}
                <ChatInputFooter
                  activeChatName={activeChat.name}
                  isSending={isSending}
                  replyingTo={replyingTo}
                  onCancelReply={handleCancelReply}
                  onSend={handleSendFromFooter}
                />
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#71717a]">
                <div className="w-16 h-16 rounded-3xl bg-[#22232c] border border-white/[0.06] flex items-center justify-center mb-4">
                  <MessageCircle className="w-8 h-8 text-[#a29bfe]" />
                </div>
                <h3 className="text-white font-bold text-base">
                  Nenhuma conversa selecionada
                </h3>
                <p className="text-xs text-[#a1a1aa] mt-1 max-w-xs">
                  Selecione um contato à esquerda ou clique no botão de nova mensagem para iniciar.
                </p>
              </div>
            )}
          </div>

          {/* ==================================================== */}
          {/* D. PAINEL DIREITO — INFO DO CONTATO / GRUPO (XL)     */}
          {/* ==================================================== */}
          {activeChat && showInfoPanel && (
            <aside className="hidden xl:flex w-[290px] shrink-0 bg-[#131316] border-l border-white/[0.06] flex-col p-4 gap-4 overflow-y-auto no-scrollbar">
              {/* Card Superior: Arquivos & Mídias */}
              <div className="bg-[#18191e] rounded-[24px] p-4 border border-white/[0.06] space-y-3.5 shadow-lg">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold text-white tracking-tight">
                    Arquivos & Mídias
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowInfoPanel(false)}
                    title="Fechar painel"
                    className="w-6 h-6 rounded-full hover:bg-white/10 text-[#71717a] hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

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
                          className="w-full h-20 rounded-2xl object-cover border border-white/10 cursor-pointer hover:opacity-90 transition-opacity"
                        />
                      );
                    })}
                  </div>
                )}

                {/* Contadores Reais de Mídia da Conversa */}
                <div className="space-y-2 pt-1 text-xs">
                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-white/[0.03]">
                    <div className="flex items-center gap-2.5 text-[#d4d4d8]">
                      <ImageIcon className="w-4 h-4 text-[#a29bfe]" />
                      <span>Fotos</span>
                    </div>
                    <span className="font-bold text-white">{mediaStats.photosCount}</span>
                  </div>

                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-white/[0.03]">
                    <div className="flex items-center gap-2.5 text-[#d4d4d8]">
                      <Video className="w-4 h-4 text-[#38bdf8]" />
                      <span>Vídeos</span>
                    </div>
                    <span className="font-bold text-white">{mediaStats.videosCount}</span>
                  </div>

                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-white/[0.03]">
                    <div className="flex items-center gap-2.5 text-[#d4d4d8]">
                      <Music className="w-4 h-4 text-[#4ade80]" />
                      <span>Áudios / Voz</span>
                    </div>
                    <span className="font-bold text-white">{mediaStats.audiosCount}</span>
                  </div>

                  <div className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-white/[0.03]">
                    <div className="flex items-center gap-2.5 text-[#d4d4d8]">
                      <FileText className="w-4 h-4 text-amber-300" />
                      <span>Documentos</span>
                    </div>
                    <span className="font-bold text-white">{mediaStats.docsCount}</span>
                  </div>
                </div>
              </div>

              {/* Card Inferior Pastel Lavanda (Inspirado na Referência Dribbble) */}
              <div className="bg-[#ece8fd] text-[#1e1b4b] rounded-[24px] p-4 flex-1 flex flex-col justify-between shadow-xl">
                <div className="space-y-3">
                  {/* Resumo do Contato */}
                  <div className="flex items-center gap-3 pb-3 border-b border-[#1e1b4b]/10">
                    {activeChat.avatar ? (
                      <img
                        src={activeChat.avatar}
                        alt={activeChat.name}
                        className="w-12 h-12 rounded-[16px] object-cover shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-[16px] bg-[#6c5ce7] text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm">
                        {activeChat.initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h5 className="font-extrabold text-sm text-[#1e1b4b] truncate">
                        {activeChat.name}
                      </h5>
                      <p className="text-[11px] font-semibold text-[#4c1d95]/80 truncate">
                        {activeChat.number}
                      </p>
                      {activeChat.lists && activeChat.lists.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {activeChat.lists.map((l) => (
                            <span
                              key={l}
                              className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-[#6c5ce7] text-white"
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
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/60 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Star
                          className={`w-3.5 h-3.5 ${
                            activeChat.isFavorite
                              ? "text-amber-500 fill-amber-500"
                              : "text-[#4c1d95]"
                          }`}
                        />
                        <span>
                          {activeChat.isFavorite ? "Favoritado" : "Favoritar contato"}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        executeChatAction(
                          activeChat.id,
                          activeChat.muted ? "unmute" : "mute",
                          { durationMs: 8 * 60 * 60 * 1000 }
                        )
                      }
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/60 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {activeChat.muted ? (
                          <Bell className="w-3.5 h-3.5 text-[#4c1d95]" />
                        ) : (
                          <BellOff className="w-3.5 h-3.5 text-[#4c1d95]" />
                        )}
                        <span>
                          {activeChat.muted ? "Reativar som" : "Silenciar (8h)"}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        executeChatAction(
                          activeChat.id,
                          activeChat.archived ? "unarchive" : "archive"
                        )
                      }
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/60 hover:bg-white text-[#1e1b4b] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Archive className="w-3.5 h-3.5 text-[#4c1d95]" />
                        <span>
                          {activeChat.archived ? "Desarquivar" : "Arquivar conversa"}
                        </span>
                      </span>
                    </button>

                    {/* Tags / Listas rápidas */}
                    <div className="pt-1">
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#4c1d95]/70 px-1">
                        Listas CRM
                      </span>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {customLists.map((listName) => {
                          const active = activeChat.lists?.includes(listName);
                          return (
                            <button
                              key={`info-list-${listName}`}
                              type="button"
                              onClick={() =>
                                executeChatAction(activeChat.id, "assignList", {
                                  listName,
                                })
                              }
                              className={`px-2.5 py-1 rounded-full text-[10.5px] font-extrabold transition-colors cursor-pointer ${
                                active
                                  ? "bg-[#6c5ce7] text-white shadow-sm"
                                  : "bg-white/60 hover:bg-white text-[#1e1b4b]"
                              }`}
                            >
                              {active ? `✓ ${listName}` : `+ ${listName}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Rodapé do Card Lavanda: Limpar & Bloquear */}
                <div className="pt-3 mt-3 border-t border-[#1e1b4b]/10 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          `Deseja limpar as mensagens da conversa com ${activeChat.name}?`
                        )
                      ) {
                        executeChatAction(activeChat.id, "clear");
                      }
                    }}
                    className="flex-1 py-2 px-2.5 rounded-xl bg-white/50 hover:bg-white text-[#1e1b4b] text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Limpar</span>
                  </button>

                  {!activeChat.isGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        const act = activeChat.isBlocked ? "unblock" : "block";
                        if (
                          confirm(
                            activeChat.isBlocked
                              ? `Desbloquear ${activeChat.name}?`
                              : `Bloquear ${activeChat.name}?`
                          )
                        ) {
                          executeChatAction(activeChat.id, act);
                        }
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
          )}
        </div>
      )}
    </div>
  );
}
