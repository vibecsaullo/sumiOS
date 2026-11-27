"use client";

import React from "react";
import {
  ArrowLeft,
  Reply,
  Clock,
  Download,
  FileText,
  FileCode,
  Image as ImageIcon,
  Paperclip,
  ShieldAlert,
  Archive,
  ArchiveRestore,
  Trash2,
  Mail,
  MailOpen,
  Star,
  Loader2,
} from "lucide-react";
import { EmailMessage, EmailAttachment, EmailActionType } from "@/lib/email/types";
import { Button } from "@/components/ui/button";

interface EmailViewerProps {
  email: EmailMessage;
  loadingBody?: boolean;
  onBack: () => void;
  onReply: (email: EmailMessage) => void;
  onAction?: (email: EmailMessage, action: EmailActionType) => void;
}

export const EmailViewer: React.FC<EmailViewerProps> = ({
  email,
  loadingBody,
  onBack,
  onReply,
  onAction,
}) => {
  const getAttachmentIcon = (att: EmailAttachment) => {
    const ext = att.filename.split(".").pop()?.toLowerCase();
    if (ext === "pdf" || att.mimeType.includes("pdf")) {
      return { icon: FileText, bg: "bg-[#ffdcd5] text-[#7f1d1d]" };
    }
    if (
      ["png", "jpg", "jpeg", "svg", "webp"].includes(ext || "") ||
      att.mimeType.includes("image")
    ) {
      return { icon: ImageIcon, bg: "bg-[#ece8fd] text-[#4c1d95]" };
    }
    if (["doc", "docx"].includes(ext || "")) {
      return { icon: FileCode, bg: "bg-[#cff0f8] text-[#0c4a6e]" };
    }
    return { icon: Paperclip, bg: "bg-[#d8f3e5] text-[#14532d]" };
  };

  const handleDownload = (att: EmailAttachment) => {
    if (att.data) {
      const link = document.createElement("a");
      link.href = `data:${att.mimeType};base64,${att.data}`;
      link.download = att.filename;
      link.click();
    } else {
      alert(`Download de "${att.filename}" (${att.size})`);
    }
  };

  const isInTrashOrSpam = email.folder === "trash" || email.folder === "spam";
  const isArchived = email.folder === "archived";

  return (
    <div className="bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[28px] p-4 sm:p-8 space-y-5 sm:space-y-6 animate-fade-in shadow-sm">
      {/* Top Navigation & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 pb-4 border-b border-[#eef0f6]">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#18181b] text-xs font-semibold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar para lista</span>
        </button>

        <div className="flex items-center gap-1.5">
          {onAction && (
            <>
              {/* Estrela / Favoritar */}
              <button
                type="button"
                onClick={() => onAction(email, "toggleStar")}
                title={email.isStarred ? "Remover estrela" : "Com estrela"}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    email.isStarred ? "text-amber-400 fill-amber-400" : ""
                  }`}
                />
              </button>

              {/* Arquivar / Mover para Caixa de Entrada */}
              <button
                type="button"
                onClick={() =>
                  onAction(
                    email,
                    isArchived || isInTrashOrSpam ? "unarchive" : "archive"
                  )
                }
                title={
                  isArchived || isInTrashOrSpam
                    ? "Mover para Caixa de Entrada"
                    : "Arquivar e-mail"
                }
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                {isArchived || isInTrashOrSpam ? (
                  <ArchiveRestore className="w-3.5 h-3.5 text-[#16a34a]" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Marcar como não lida / lida */}
              <button
                type="button"
                onClick={() =>
                  onAction(email, email.isRead ? "markUnread" : "markRead")
                }
                title={email.isRead ? "Marcar como não lido" : "Marcar como lido"}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                {email.isRead ? (
                  <Mail className="w-3.5 h-3.5" />
                ) : (
                  <MailOpen className="w-3.5 h-3.5 text-[#6c63ff]" />
                )}
              </button>

              {/* Mover para Spam */}
              {email.folder !== "spam" && (
                <button
                  type="button"
                  onClick={() => onAction(email, "spam")}
                  title="Denunciar Spam"
                  className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-amber-100 text-[#64748b] hover:text-amber-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Mover para Lixeira / Excluir Definitivamente */}
              <button
                type="button"
                onClick={() =>
                  onAction(email, isInTrashOrSpam ? "deleteForever" : "trash")
                }
                title={
                  isInTrashOrSpam
                    ? "Excluir permanentemente"
                    : "Mover para Lixeira"
                }
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-red-50 text-[#64748b] hover:text-red-600 flex items-center justify-center transition-colors mr-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <Button
            variant="primary"
            size="sm"
            onClick={() => onReply(email)}
            icon={<Reply className="w-3.5 h-3.5 text-white" strokeWidth={2.4} />}
          >
            Responder
          </Button>
        </div>
      </div>

      {/* Spam / Trash Alert Banner */}
      {email.folder === "spam" && (
        <div className="p-4 rounded-[20px] bg-red-50 border border-red-200 flex items-center justify-between gap-3 text-xs text-red-800">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-red-500 shrink-0" />
            <div>
              <p className="font-bold">Esta mensagem foi classificada como Spam</p>
              <p className="text-[11px] opacity-80 mt-0.5">
                Cuidado com links ou solicitações de informações confidenciais.
              </p>
            </div>
          </div>
          {onAction && (
            <button
              type="button"
              onClick={() => onAction(email, "unarchive")}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-red-100 text-red-800 border border-red-200 font-bold text-[11px] shrink-0 cursor-pointer"
            >
              Não é Spam
            </button>
          )}
        </div>
      )}

      {email.folder === "trash" && (
        <div className="p-4 rounded-[20px] bg-[#ffe9a8]/40 border border-[#ffe9a8] flex items-center justify-between gap-3 text-xs text-[#78350f]">
          <div className="flex items-center gap-3">
            <Trash2 className="w-4 h-4 text-[#78350f] shrink-0" />
            <span className="font-semibold">Esta mensagem está na Lixeira.</span>
          </div>
          {onAction && (
            <button
              type="button"
              onClick={() => onAction(email, "unarchive")}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-[#ffe9a8] text-[#78350f] font-bold text-[11px] shrink-0 cursor-pointer shadow-2xs"
            >
              Restaurar para Entrada
            </button>
          )}
        </div>
      )}

      {/* Email Subject Title */}
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#18181b] tracking-tight leading-snug">
          {email.subject}
        </h2>
      </div>

      {/* Sender & Recipient Metadata */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-[22px] bg-[#f8f9fc] border border-[#eef0f6]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[14px] bg-[#ece8fd] text-[#4c1d95] font-bold text-sm flex items-center justify-center shrink-0">
            {email.from.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#18181b]">{email.from}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#f1effe] text-[#6c63ff]">
                {email.provider === "google" ? "Gmail" : "Outlook"}
              </span>
            </div>
            <p className="text-xs text-[#64748b] mt-0.5">Para: {email.to}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-[#64748b] font-medium self-end sm:self-auto">
          <Clock className="w-3.5 h-3.5 text-[#94a3b8]" />
          <span>{email.date}</span>
        </div>
      </div>

      {/* Email Body Content */}
      <div className="pt-2 space-y-3">
        {loadingBody && (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f1effe] border border-[#e5e0fe] text-xs text-[#6c63ff] font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6c63ff]" />
            <span>Carregando mensagem completa e anexos...</span>
          </div>
        )}
        <div className="text-sm sm:text-[14.5px] text-[#1e293b] leading-relaxed whitespace-pre-wrap font-normal selection:bg-[#6c63ff]/20">
          {email.body || email.snippet}
        </div>
      </div>

      {/* Attachments Section */}
      {email.attachments && email.attachments.length > 0 && (
        <div className="pt-4 border-t border-[#eef0f6] space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#64748b]">
            <Paperclip className="w-4 h-4 text-[#6c63ff]" />
            <span>Anexos ({email.attachments.length})</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {email.attachments.map((att) => {
              const { icon: Icon, bg } = getAttachmentIcon(att);
              return (
                <div
                  key={att.id}
                  className="bg-[#f8f9fc] border border-[#eef0f6] hover:border-[#6c63ff]/40 rounded-[20px] p-3.5 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full ${bg} flex items-center justify-center shrink-0 font-bold`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={2} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#18181b] truncate">
                        {att.filename}
                      </p>
                      <span className="text-[10.5px] text-[#64748b]">
                        {att.size}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownload(att)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-[#6c63ff] hover:text-white border border-[#eef0f6] text-xs font-semibold text-[#18181b] transition-colors shrink-0 cursor-pointer shadow-2xs"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>Baixar</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
