"use client";

import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Reply,
  ReplyAll,
  Forward,
  Pin,
  RotateCcw,
  Ban,
  Printer,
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
  Tag,
  Eye,
  X,
  Lock,
  UserPlus,
  Calendar,
  Briefcase,
  UserCheck,
} from "lucide-react";
import { EmailMessage, EmailAttachment, EmailActionType, EmailLabel } from "@/lib/email/types";
import { buildZipBlob } from "@/lib/email/zip";
import { Button } from "@/components/ui/button";

interface EmailViewerProps {
  email: EmailMessage;
  loadingBody?: boolean;
  availableLabels?: EmailLabel[];
  onBack: () => void;
  onReply: (email: EmailMessage) => void;
  onReplyAll?: (email: EmailMessage) => void;
  onForward?: (email: EmailMessage) => void;
  onAction?: (email: EmailMessage, action: EmailActionType, payload?: Record<string, any>) => void;
}

export const EmailViewer: React.FC<EmailViewerProps> = ({
  email,
  loadingBody,
  availableLabels = [],
  onBack,
  onReply,
  onReplyAll,
  onForward,
  onAction,
}) => {
  const [showSnoozeMenu, setShowSnoozeMenu] = useState(false);
  const [customSnoozeAt, setCustomSnoozeAt] = useState("");
  const [previewAttachment, setPreviewAttachment] = useState<EmailAttachment | null>(null);

  // Bloco C: Notas Internas, CRM Link & Agendamento
  const [notes, setNotes] = useState<{ id: string; text: string; authorEmail: string; createdAt: string }[]>([]);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [leads, setLeads] = useState<any[]>([]);
  const [linkedLeadId, setLinkedLeadId] = useState<string | null>(email.leadId || null);
  const [ownerName, setOwnerName] = useState<string>(email.ownerName || "");
  const [showCalForm, setShowCalForm] = useState(false);
  const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calTime, setCalTime] = useState("10:00");
  const [calFeedback, setCalFeedback] = useState<string | null>(null);

  const threadKey = email.threadId || email.id;

  useEffect(() => {
    setLinkedLeadId(email.leadId || null);
    setOwnerName(email.ownerName || "");
    setCalFeedback(null);
    setShowCalForm(false);

    fetch(`/api/email/notes?threadId=${encodeURIComponent(threadKey)}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.notes)) setNotes(d.notes);
      })
      .catch(() => {});

    try {
      const raw = localStorage.getItem("@sumios:leads-data-v2");
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        setLeads(parsed);
        if (!email.leadId) {
          const senderEmail = (
            email.from.includes("<") ? email.from.split("<")[1].replace(">", "") : email.from
          )
            .trim()
            .toLowerCase();
          const match = parsed.find(
            (l: any) => l.email && String(l.email).toLowerCase() === senderEmail
          );
          if (match) setLinkedLeadId(match.id);
        }
      }
    } catch {}
  }, [threadKey, email.from, email.leadId, email.ownerName]);

  const linkedLead = leads.find((l) => l.id === linkedLeadId) || null;

  const handleSaveInternalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch("/api/email/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: threadKey, text: noteInput.trim() }),
      });
      const data = await res.json();
      if (data.note) {
        setNotes((prev) => [...prev, data.note]);
        setNoteInput("");
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreateLeadOneClick = async () => {
    const senderEmail = (
      email.from.includes("<") ? email.from.split("<")[1].replace(">", "") : email.from
    ).trim();
    const senderName = email.from.split("<")[0].replace(/"/g, "").trim() || senderEmail;
    const newLead = {
      id: `lead-${Date.now()}`,
      title: email.subject || `E-mail · ${senderName}`,
      clientName: senderName,
      email: senderEmail,
      phone: "",
      value: 0,
      columnId: "chegou",
      updatedAt: new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
    };
    const next = [newLead, ...leads];
    setLeads(next);
    setLinkedLeadId(newLead.id);
    try {
      localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(next));
    } catch {}
    await fetch("/api/email/crm-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: threadKey, leadId: newLead.id }),
    }).catch(() => {});
  };

  const handleLinkLead = async (leadId: string | null) => {
    setLinkedLeadId(leadId);
    await fetch("/api/email/crm-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: threadKey, leadId }),
    }).catch(() => {});
  };

  const handleChangeLeadStage = (columnId: string) => {
    if (!linkedLead) return;
    const next = leads.map((l) => (l.id === linkedLead.id ? { ...l, columnId } : l));
    setLeads(next);
    try {
      localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(next));
    } catch {}
  };

  const handleSaveOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/email/crm-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: threadKey, ownerName: ownerName.trim() || null }),
    }).catch(() => {});
  };

  const handleCreateCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const senderName = email.from.split("<")[0].replace(/"/g, "").trim() || email.from;
    const startIso = new Date(`${calDate}T${calTime}:00`).toISOString();
    const endIso = new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString();
    const res = await fetch("/api/calendar/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `Reunião · ${email.subject}`,
        description: `Originado do e-mail com ${email.from} (Thread ${threadKey})`,
        start_at: startIso,
        end_at: endIso,
        kind: "appointment",
        status: "scheduled",
        client_name: senderName,
        category: "Reunião",
        lead_id: linkedLeadId || null,
      }),
    }).catch(() => null);
    if (!res || !res.ok) {
      try {
        const raw = localStorage.getItem("@sumios:calendar-events-v2");
        const arr = raw ? JSON.parse(raw) : [];
        arr.push({
          id: `ev-${Date.now()}`,
          title: `Reunião · ${email.subject}`,
          clientName: senderName,
          type: "meeting",
          date: calDate,
          time: calTime,
          start_at: startIso,
          end_at: endIso,
          kind: "appointment",
          status: "scheduled",
          lead_id: linkedLeadId || null,
        });
        localStorage.setItem("@sumios:calendar-events-v2", JSON.stringify(arr));
      } catch {}
    }
    setCalFeedback(`Agendado para ${calDate.split("-").reverse().join("/")} às ${calTime}`);
    setShowCalForm(false);
  };

  const handleDownloadAllZip = () => {
    const withData = (email.attachments || []).filter((a) => Boolean(a.data));
    if (withData.length === 0) return;
    const blob = buildZipBlob(
      withData.map((a) => ({ name: a.filename, base64: a.data! }))
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `anexos-${(email.subject || "email").replace(/[^a-z0-9_-]+/gi, "_").slice(0, 30)}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };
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

  const handleExportEml = () => {
    const eml = [
      `From: ${email.from}`,
      `To: ${email.to}`,
      ...(email.cc ? [`Cc: ${email.cc}`] : []),
      `Subject: ${email.subject}`,
      `Date: ${email.sentAtIso || email.date}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=utf-8`,
      "",
      email.body || email.snippet || "",
    ].join("\r\n");
    const blob = new Blob([eml], { type: "message/rfc822;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(email.subject || "email").replace(/[^a-z0-9_-]+/gi, "_").slice(0, 40)}.eml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="bg-white h-full flex flex-col overflow-y-auto p-5 sm:p-7 space-y-5 animate-fade-in">
      {/* Top Navigation & Actions Bar (Reference Style + SumiOS DS) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#eef0f6]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onBack}
            className="lg:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f4f5f9] text-[#18181b] text-xs font-semibold mr-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar</span>
          </button>

          <button
            type="button"
            onClick={() => onReply(email)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-[#f1effe] text-[#18181b] hover:text-[#6c63ff] text-xs font-semibold transition-colors cursor-pointer"
          >
            <Reply className="w-3.5 h-3.5" />
            <span>Responder</span>
          </button>

          {onReplyAll && (
            <button
              type="button"
              onClick={() => onReplyAll(email)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-[#f1effe] text-[#18181b] hover:text-[#6c63ff] text-xs font-semibold transition-colors cursor-pointer"
            >
              <ReplyAll className="w-3.5 h-3.5" />
              <span>Responder a todos</span>
            </button>
          )}

          {onForward && (
            <button
              type="button"
              onClick={() => onForward(email)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-[#f1effe] text-[#18181b] hover:text-[#6c63ff] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Forward className="w-3.5 h-3.5" />
              <span>Encaminhar</span>
            </button>
          )}

          {onAction && (
            <>
              <button
                type="button"
                onClick={() => onAction(email, isInTrashOrSpam ? "deleteForever" : "trash")}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-red-50 text-[#18181b] hover:text-red-600 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isInTrashOrSpam ? "Excluir" : "Excluir"}</span>
              </button>

              <button
                type="button"
                onClick={() => onAction(email, "toggleStar")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  email.isStarred
                    ? "bg-[#f1effe] text-[#6c63ff]"
                    : "hover:bg-[#f1effe] text-[#18181b] hover:text-[#6c63ff]"
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${email.isStarred ? "text-[#6c63ff] fill-[#6c63ff]" : ""}`} />
                <span>Importante</span>
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {onAction && (
            <>
              {/* Fixar no topo */}
              <button
                type="button"
                onClick={() => onAction(email, email.isPinned ? "unpin" : "pin")}
                title={email.isPinned ? "Desafixar do topo" : "Fixar no topo"}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  email.isPinned
                    ? "bg-[#f1effe] text-[#6c63ff]"
                    : "bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b] hover:text-[#18181b]"
                }`}
              >
                <Pin className={`w-3.5 h-3.5 ${email.isPinned ? "rotate-45 fill-[#6c63ff]" : ""}`} />
              </button>

              {/* Restaurar / Não é spam / Arquivar */}
              {email.folder === "spam" ? (
                <button
                  type="button"
                  onClick={() => onAction(email, "notSpam")}
                  title="Não é spam"
                  className="px-2.5 h-8 rounded-full bg-[#d8f3e5] text-[#14532d] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ArchiveRestore className="w-3.5 h-3.5" />
                  <span>Não é spam</span>
                </button>
              ) : email.folder === "trash" ? (
                <button
                  type="button"
                  onClick={() => onAction(email, "restore")}
                  title="Restaurar"
                  className="px-2.5 h-8 rounded-full bg-[#d8f3e5] text-[#14532d] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAction(email, isArchived ? "unarchive" : "archive")}
                  title={isArchived ? "Mover para Caixa de Entrada" : "Arquivar"}
                  className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isArchived ? <ArchiveRestore className="w-3.5 h-3.5 text-[#16a34a]" /> : <Archive className="w-3.5 h-3.5" />}
                </button>
              )}

              {/* Lido / Não lido */}
              <button
                type="button"
                onClick={() => onAction(email, email.isRead ? "markUnread" : "markRead")}
                title={email.isRead ? "Marcar como não lido" : "Marcar como lido"}
                className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                {email.isRead ? <Mail className="w-3.5 h-3.5" /> : <MailOpen className="w-3.5 h-3.5 text-[#6c63ff]" />}
              </button>

              {/* Spam */}
              {email.folder !== "spam" && (
                <button
                  type="button"
                  onClick={() => onAction(email, "spam")}
                  title="Mover para Lixo eletrônico"
                  className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-amber-100 text-[#64748b] hover:text-amber-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Snooze */}
              {email.snoozedUntil ? (
                <button
                  type="button"
                  onClick={() => onAction(email, "unsnooze")}
                  title="Remover adiamento"
                  className="px-2.5 h-8 rounded-full bg-[#f1effe] text-[#6c63ff] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Reabrir</span>
                </button>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowSnoozeMenu((v) => !v)}
                    title="Adiar (Snooze)"
                    className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                  </button>
                  {showSnoozeMenu && (
                    <div className="absolute right-0 mt-2 w-60 bg-white border border-[#eef0f6] rounded-2xl p-2 z-30 space-y-1 text-xs shadow-lg">
                      {[
                        { label: "Mais tarde hoje (+3h)", date: new Date(Date.now() + 3 * 3600 * 1000).toISOString() },
                        {
                          label: "Amanhã às 09:00",
                          date: (() => {
                            const d = new Date();
                            d.setDate(d.getDate() + 1);
                            d.setHours(9, 0, 0, 0);
                            return d.toISOString();
                          })(),
                        },
                        { label: "Próxima semana (7 dias)", date: new Date(Date.now() + 7 * 86400 * 1000).toISOString() },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            setShowSnoozeMenu(false);
                            onAction(email, "snooze", { snoozedUntil: opt.date });
                          }}
                          className="w-full text-left px-3 py-1.5 rounded-xl hover:bg-[#f1effe] font-semibold text-[#18181b] cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                      <div className="pt-1 border-t border-[#eef0f6] flex items-center gap-1">
                        <input
                          type="datetime-local"
                          value={customSnoozeAt}
                          onChange={(e) => setCustomSnoozeAt(e.target.value)}
                          className="flex-1 bg-[#f8f9fc] rounded-lg px-2 py-1 text-[11px] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!customSnoozeAt) return;
                            setShowSnoozeMenu(false);
                            onAction(email, "snooze", { snoozedUntil: new Date(customSnoozeAt).toISOString() });
                          }}
                          className="px-2 py-1 rounded-lg bg-[#6c63ff] text-white text-[10px] font-bold cursor-pointer"
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Bloquear */}
              <button
                type="button"
                onClick={() => onAction(email, "blockSender", { sender: email.from, matchType: "email" })}
                title="Bloquear remetente"
                className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-red-50 text-[#64748b] hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportEml}
            title="Exportar .eml"
            className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handlePrint}
            title="Imprimir / PDF"
            className="w-8 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>

          {email.listUnsubscribeUrl && (
            <a
              href={email.listUnsubscribeUrl}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 h-8 rounded-full bg-[#f8f9fc] hover:bg-[#eef0f6] text-[#475569] text-[11px] font-bold flex items-center"
            >
              Cancelar inscrição
            </a>
          )}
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

      {/* Sender & Subject Header (Reference Style + SumiOS DS) */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#eef0f6]">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-full bg-[#f1effe] text-[#6c63ff] font-extrabold text-sm flex items-center justify-center shrink-0">
            {email.from.replace(/"/g, "").trim().slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[15px] font-extrabold text-[#18181b] truncate">
                {email.from.split("<")[0].replace(/"/g, "").trim() || email.from}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#f1effe] text-[#6c63ff]">
                {email.provider === "google" ? "Gmail" : "Outlook"}
              </span>
            </div>
            <h2 className="text-sm font-bold text-[#18181b] leading-snug">
              {email.subject}
            </h2>
            <p className="text-xs text-[#64748b] truncate">
              <span className="text-[#94a3b8]">Para:</span> {email.to}
              {email.cc ? (
                <>
                  <span className="mx-2 text-[#cbd5e1]">·</span>
                  <span className="text-[#94a3b8]">Cc:</span> {email.cc}
                </>
              ) : null}
            </p>
          </div>
        </div>

        <span className="text-xs font-medium text-[#64748b] shrink-0 pt-0.5">
          {email.date}
        </span>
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#64748b]">
              <Paperclip className="w-4 h-4 text-[#6c63ff]" />
              <span>Anexos ({email.attachments.length})</span>
            </div>
            {email.attachments.filter((a) => a.data).length > 1 && (
              <button
                type="button"
                onClick={handleDownloadAllZip}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f1effe] hover:bg-[#e5e0fe] text-xs font-bold text-[#6c63ff] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar todos (.zip)</span>
              </button>
            )}
          </div>

          {previewAttachment && previewAttachment.data && (
            <div className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{previewAttachment.filename}</span>
                <button type="button" onClick={() => setPreviewAttachment(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {previewAttachment.mimeType.includes("image") ? (
                <img
                  src={`data:${previewAttachment.mimeType};base64,${previewAttachment.data}`}
                  alt={previewAttachment.filename}
                  className="max-h-72 rounded-xl object-contain mx-auto"
                />
              ) : (
                <iframe
                  src={`data:${previewAttachment.mimeType};base64,${previewAttachment.data}`}
                  className="w-full h-72 rounded-xl border border-[#eef0f6]"
                  title={previewAttachment.filename}
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {email.attachments.map((att) => {
              const { icon: Icon, bg } = getAttachmentIcon(att);
              const canPreview =
                Boolean(att.data) &&
                (att.mimeType.includes("image") || att.mimeType.includes("pdf"));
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

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canPreview && (
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment(att)}
                        title="Pré-visualizar"
                        className="p-1.5 rounded-full bg-white hover:bg-[#f1effe] border border-[#eef0f6] text-[#6c63ff] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownload(att)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-[#6c63ff] hover:text-white border border-[#eef0f6] text-xs font-semibold text-[#18181b] transition-colors cursor-pointer shadow-2xs"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>Baixar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bloco C: CRM Integrado & Notas Internas */}
      <div className="pt-5 border-t border-[#eef0f6] grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card CRM */}
        <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-[22px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#64748b] flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#6c63ff]" />
              <span>CRM da Conversa</span>
            </span>
            {!linkedLead ? (
              <button
                type="button"
                onClick={handleCreateLeadOneClick}
                className="px-3 py-1 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                <span>Criar Lead em 1 clique</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLinkLead(null)}
                className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
              >
                Desvincular
              </button>
            )}
          </div>

          {linkedLead ? (
            <div className="p-3 rounded-2xl bg-white border border-[#eef0f6] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#18181b]">{linkedLead.clientName || linkedLead.title}</span>
                <span className="px-2 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff] font-bold text-[10px]">
                  {linkedLead.columnId}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {["chegou", "conversando", "proposta", "reuniao", "fechou"].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleChangeLeadStage(st)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                      linkedLead.columnId === st
                        ? "bg-[#6c63ff] text-white"
                        : "bg-[#f4f5f9] text-[#64748b]"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            leads.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value && handleLinkLead(e.target.value)}
                className="w-full px-3 py-2 rounded-full bg-white border border-[#eef0f6] text-xs font-semibold text-[#475569] outline-none"
              >
                <option value="">Vincular a um negócio existente...</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.clientName || l.title} {l.email ? `(${l.email})` : ""}
                  </option>
                ))}
              </select>
            )
          )}

          <form onSubmit={handleSaveOwner} className="flex items-center gap-2">
            <UserCheck className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Responsável pelo atendimento..."
              className="flex-1 bg-white border border-[#eef0f6] rounded-full px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[11px] font-bold cursor-pointer"
            >
              Salvar
            </button>
          </form>

          <div>
            <button
              type="button"
              onClick={() => setShowCalForm((v) => !v)}
              className="w-full py-2 px-3 rounded-xl bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-xs font-bold text-[#18181b] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-[#6c63ff]" />
              <span>Criar compromisso no Calendário</span>
            </button>
            {calFeedback && (
              <p className="text-[11px] font-bold text-[#16a34a] mt-1.5">{calFeedback}</p>
            )}
            {showCalForm && (
              <form onSubmit={handleCreateCalendarEvent} className="mt-2 flex items-center gap-2">
                <input
                  type="date"
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-[#eef0f6] text-xs"
                  required
                />
                <input
                  type="time"
                  value={calTime}
                  onChange={(e) => setCalTime(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-[#eef0f6] text-xs"
                  required
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-[#6c63ff] text-white text-xs font-bold cursor-pointer"
                >
                  Agendar
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Card Notas Internas (nunca saem por e-mail) */}
        <div className="bg-[#fefce8] border border-[#fde047] rounded-[22px] p-4 space-y-3">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#a16207] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            <span>Notas Internas · Apenas Equipe</span>
          </span>
          <div className="space-y-2 max-h-36 overflow-y-auto">
            {notes.length === 0 ? (
              <p className="text-xs text-[#a16207]/80">Nenhuma nota interna nesta conversa.</p>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="p-2.5 rounded-xl bg-white/80 text-xs text-[#713f12]">
                  <p>{n.text}</p>
                  <span className="text-[10px] text-[#a16207]">
                    {n.authorEmail} · {new Date(n.createdAt).toLocaleString("pt-BR")}
                  </span>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSaveInternalNote} className="flex items-center gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Adicionar nota interna..."
              className="flex-1 bg-white border border-[#fde047] rounded-full px-3 py-1.5 text-xs text-[#713f12] outline-none"
            />
            <button
              type="submit"
              disabled={savingNote || !noteInput.trim()}
              className="px-3 py-1.5 rounded-full bg-[#ca8a04] hover:bg-[#a16207] disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
            >
              Salvar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
