"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  X,
  Send,
  Mail,
  Loader2,
  Paperclip,
  Clock,
  FileText,
  Sparkles,
  Trash2,
  AlertTriangle,
  Eye,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectPill } from "@/components/ui/select-pill";
import {
  ConnectedAccountSummary,
  EmailSignature,
  EmailTemplate,
} from "@/lib/email/types";

export interface ComposePayload {
  fromAccount: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
  referencesHeader?: string;
  scheduledAt?: string;
  followUpIfNoReplyAt?: string;
  trackingEnabled?: boolean;
  draftId?: string;
  gmailDraftId?: string;
  attachments: LocalAttachment[];
}

export interface LocalAttachment {
  filename: string;
  mimeType: string;
  size: string;
  content: string; // base64
}

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onQueueSend?: (payload: ComposePayload) => void;
  accounts?: ConnectedAccountSummary[];
  activeAccountEmail?: string;
  knownContacts?: { name: string; email: string; company?: string; value?: number }[];
  initialTo?: string;
  initialCc?: string;
  initialBcc?: string;
  initialSubject?: string;
  initialBody?: string;
  initialAttachments?: LocalAttachment[];
  initialThreadId?: string;
  initialInReplyTo?: string;
  initialReferencesHeader?: string;
  initialDraftId?: string;
}

const MAX_GMAIL_ENCODED_BYTES = 25 * 1024 * 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_ACCOUNTS: NonNullable<ComposeModalProps["accounts"]> = [];
const EMPTY_CONTACTS: { name: string; email: string }[] = [];
const EMPTY_ATTACHMENTS: LocalAttachment[] = [];

function validateEmailList(raw: string): boolean {
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((p) => {
    const match = p.match(/<([^>]+)>/);
    return EMAIL_REGEX.test((match ? match[1] : p).trim());
  });
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onQueueSend,
  accounts = EMPTY_ACCOUNTS,
  activeAccountEmail,
  knownContacts = EMPTY_CONTACTS,
  initialTo = "",
  initialCc = "",
  initialBcc = "",
  initialSubject = "",
  initialBody = "",
  initialAttachments = EMPTY_ATTACHMENTS,
  initialThreadId,
  initialInReplyTo,
  initialReferencesHeader,
  initialDraftId,
}) => {
  const [fromAccount, setFromAccount] = useState(activeAccountEmail || "");
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState(initialCc);
  const [bcc, setBcc] = useState(initialBcc);
  const [showCcBcc, setShowCcBcc] = useState(Boolean(initialCc || initialBcc));
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [attachments, setAttachments] = useState<LocalAttachment[]>(initialAttachments);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Schedule & Follow-up & Tracking
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState("");
  const [followUpHours, setFollowUpHours] = useState<string>("");
  const [trackingEnabled, setTrackingEnabled] = useState(false);

  // Drafts autosave
  const [draftId, setDraftId] = useState<string | undefined>(initialDraftId);
  const [gmailDraftId, setGmailDraftId] = useState<string | undefined>(undefined);
  const [draftStatus, setDraftStatus] = useState<string | null>(null);

  // Templates & Signatures
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [newTplTitle, setNewTplTitle] = useState("");
  const [signatures, setSignatures] = useState<EmailSignature[]>([]);
  const [showSignatureEditor, setShowSignatureEditor] = useState(false);
  const [sigText, setSigText] = useState("");

  // Autocomplete & Preview
  const [toFocused, setToFocused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewAtt, setPreviewAtt] = useState<LocalAttachment | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setFromAccount(activeAccountEmail || accounts[0]?.email || "");
    setTo(initialTo);
    setCc(initialCc);
    setBcc(initialBcc);
    setShowCcBcc(Boolean(initialCc || initialBcc));
    setSubject(initialSubject);
    setBody(initialBody);
    setAttachments(initialAttachments || EMPTY_ATTACHMENTS);
    setDraftId(initialDraftId);
    setGmailDraftId(undefined);
    setDraftStatus(null);
    setShowSchedule(false);
    setScheduleDateTime("");
    setErrorMsg(null);

    fetch("/api/email/templates")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.templates)) setTemplates(d.templates);
      })
      .catch(() => {});

    fetch("/api/email/signatures")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.signatures)) {
          setSignatures(d.signatures);
          const def = d.signatures[0];
          if (def) {
            setSigText(def.htmlContent || "");
            const isReply = Boolean(initialThreadId || initialSubject.startsWith("Re:"));
            const shouldInsert = isReply ? def.autoInsertReply : def.autoInsertNew;
            if (shouldInsert && def.htmlContent && !initialBody.includes(def.htmlContent)) {
              setBody((prev) => `${prev}\n\n--\n${def.htmlContent}`);
            }
          }
        }
      })
      .catch(() => {});
  }, [
    isOpen,
    activeAccountEmail,
    accounts,
    initialTo,
    initialCc,
    initialBcc,
    initialSubject,
    initialBody,
    initialAttachments,
    initialThreadId,
    initialDraftId,
  ]);

  // Autosave draft after 2.5s pause
  useEffect(() => {
    if (!isOpen) return;
    if (!to.trim() && !subject.trim() && !body.trim()) return;

    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/email/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            draftId,
            gmailDraftId,
            to,
            cc,
            bcc,
            subject,
            body,
            threadId: initialThreadId,
            inReplyTo: initialInReplyTo,
            referencesHeader: initialReferencesHeader,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.draftId) setDraftId(data.draftId);
          if (data.gmailDraftId) setGmailDraftId(data.gmailDraftId);
          setDraftStatus("Rascunho salvo");
        }
      } catch {}
    }, 2500);

    return () => clearTimeout(timer);
  }, [isOpen, to, cc, bcc, subject, body, draftId, gmailDraftId, initialThreadId, initialInReplyTo, initialReferencesHeader]);

  const allContacts = useMemo(() => {
    const map = new Map<string, { name: string; email: string; company?: string; value?: number }>();
    for (const c of knownContacts) {
      if (c.email) map.set(c.email.toLowerCase(), c);
    }
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("@sumios:leads-data-v2") : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const l of parsed) {
            if (l.email && !map.has(l.email.toLowerCase())) {
              map.set(l.email.toLowerCase(), {
                name: l.clientName || l.title || l.email,
                email: l.email,
                company: l.company || l.clientName,
                value: Number(l.value || 0),
              });
            }
          }
        }
      }
    } catch {}
    return Array.from(map.values());
  }, [knownContacts]);

  const autocompleteMatches = useMemo(() => {
    const q = to.split(",").pop()?.trim().toLowerCase() || "";
    if (!toFocused || q.length < 1) return [];
    return allContacts
      .filter(
        (c) =>
          c.email.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [allContacts, to, toFocused]);

  const totalBase64Bytes = useMemo(
    () => attachments.reduce((sum, a) => sum + a.content.length, 0),
    [attachments]
  );

  const unfilledVars = useMemo(() => {
    return Array.from(new Set((`${subject} ${body}`).match(/\{\{[^}]+\}\}/g) || []));
  }, [subject, body]);

  if (!isOpen) return null;

  const appendFiles = (files: FileList | File[]) => {
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        const base64Data = result.includes(",") ? result.split(",")[1] : result;
        const sizeStr =
          file.size > 1024 * 1024
            ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(file.size / 1024))} KB`;

        setAttachments((prev) => [
          ...prev,
          {
            filename: file.name || `imagem-${Date.now()}.png`,
            mimeType: file.type || "application/octet-stream",
            size: sizeStr,
            content: base64Data,
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) appendFiles(e.target.files);
    e.target.value = "";
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      appendFiles(files);
    }
  };

  const applyTemplate = (tpl: EmailTemplate) => {
    const contact = allContacts.find((c) => c.email.toLowerCase() === to.trim().toLowerCase());
    const userAcc = accounts.find((a) => a.email === fromAccount);
    const replaceVars = (str: string) =>
      str
        .replace(/\{\{contato\.nome\}\}/gi, contact?.name || "{{contato.nome}}")
        .replace(/\{\{contato\.empresa\}\}/gi, contact?.company || "{{contato.empresa}}")
        .replace(
          /\{\{negocio\.valor\}\}/gi,
          contact?.value ? `R$ ${contact.value.toLocaleString("pt-BR")}` : "{{negocio.valor}}"
        )
        .replace(/\{\{usuario\.nome\}\}/gi, userAcc?.name || fromAccount || "{{usuario.nome}}");

    if (!subject.trim() && tpl.subject) setSubject(replaceVars(tpl.subject));
    setBody((prev) => `${replaceVars(tpl.bodyText)}${prev ? `\n\n${prev}` : ""}`);
    setShowTemplates(false);
  };

  const handleSaveTemplate = async () => {
    const title = newTplTitle.trim();
    if (!title) return;
    try {
      const res = await fetch("/api/email/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, subject, bodyText: body }),
      });
      const data = await res.json();
      if (data.template) {
        setTemplates((prev) => [data.template, ...prev]);
        setNewTplTitle("");
      }
    } catch {}
  };

  const handleSaveSignature = async () => {
    try {
      const res = await fetch("/api/email/signatures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: signatures[0]?.id,
          name: "Assinatura Padrão",
          htmlContent: sigText,
          autoInsertNew: true,
          autoInsertReply: true,
        }),
      });
      const data = await res.json();
      if (data.signature) {
        setSignatures([data.signature]);
        setShowSignatureEditor(false);
      }
    } catch {}
  };

  const handleDiscardDraft = async () => {
    if (draftId || gmailDraftId) {
      await fetch(
        `/api/email/drafts?draftId=${encodeURIComponent(draftId || "")}&gmailDraftId=${encodeURIComponent(gmailDraftId || "")}`,
        { method: "DELETE" }
      ).catch(() => {});
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateEmailList(to)) {
      setErrorMsg("Informe um destinatário válido em Para.");
      return;
    }
    if (cc.trim() && !validateEmailList(cc)) {
      setErrorMsg("Um ou mais endereços em Cc são inválidos.");
      return;
    }
    if (bcc.trim() && !validateEmailList(bcc)) {
      setErrorMsg("Um ou mais endereços em Cco são inválidos.");
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setErrorMsg("Assunto e mensagem são obrigatórios.");
      return;
    }
    if (totalBase64Bytes > MAX_GMAIL_ENCODED_BYTES) {
      setErrorMsg("O total de anexos (com Base64) excede o limite de 25 MB.");
      return;
    }

    const payload: ComposePayload = {
      fromAccount,
      to: to.trim(),
      ...(cc.trim() ? { cc: cc.trim() } : {}),
      ...(bcc.trim() ? { bcc: bcc.trim() } : {}),
      subject: subject.trim(),
      body: body.trim(),
      ...(initialThreadId ? { threadId: initialThreadId } : {}),
      ...(initialInReplyTo ? { inReplyTo: initialInReplyTo } : {}),
      ...(initialReferencesHeader ? { referencesHeader: initialReferencesHeader } : {}),
      ...(showSchedule && scheduleDateTime
        ? { scheduledAt: new Date(scheduleDateTime).toISOString() }
        : {}),
      ...(followUpHours
        ? {
            followUpIfNoReplyAt: new Date(
              Date.now() + Number(followUpHours) * 3600 * 1000
            ).toISOString(),
          }
        : {}),
      trackingEnabled,
      ...(draftId ? { draftId } : {}),
      ...(gmailDraftId ? { gmailDraftId } : {}),
      attachments,
    };

    // Se NÃO for agendado e houver Undo Send handler, delegar para janela de 7s
    if (!payload.scheduledAt && onQueueSend) {
      onQueueSend(payload);
      onClose();
      return;
    }

    setIsSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao enviar e-mail");
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Falha ao enviar e-mail.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 animate-fade-in"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) appendFiles(e.dataTransfer.files);
      }}
    >
      <div className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md" onClick={onClose} />

      <div
        className={`relative w-[calc(100vw-24px)] max-w-2xl bg-white border ${
          isDragging ? "border-[#6c63ff] ring-2 ring-[#6c63ff]" : "border-[#eef0f6]"
        } rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in max-h-[90dvh] overflow-y-auto no-scrollbar text-[#18181b]`}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight flex items-center gap-2">
                <span>Nova Mensagem</span>
                {draftStatus && (
                  <span className="text-[11px] font-semibold text-[#16a34a] bg-[#d8f3e5] px-2 py-0.5 rounded-full">
                    {draftStatus}
                  </span>
                )}
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Arraste arquivos ou cole imagens direto no corpo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 pt-4">
          {errorMsg && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {unfilledVars.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Variáveis não preenchidas: {unfilledVars.join(", ")}</span>
            </div>
          )}

          {accounts.length > 1 && (
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                Enviar como
              </label>
              <SelectPill
                value={fromAccount}
                onChange={setFromAccount}
                options={accounts.map((acc) => ({
                  value: acc.email,
                  label: `${acc.email} (${acc.provider === "google" ? "Gmail" : "Outlook"})`,
                }))}
              />
            </div>
          )}

          <div className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                Para *
              </label>
              <button
                type="button"
                onClick={() => setShowCcBcc((v) => !v)}
                className="text-[11px] font-bold text-[#6c63ff] hover:underline cursor-pointer"
              >
                {showCcBcc ? "Ocultar Cc/Cco" : "+ Cc / Cco"}
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="cliente@empresa.com"
              value={to}
              onFocus={() => setToFocused(true)}
              onBlur={() => setTimeout(() => setToFocused(false), 180)}
              onChange={(e) => setTo(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm outline-none"
            />
            {autocompleteMatches.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-[#eef0f6] rounded-2xl shadow-xl p-1.5 z-30">
                {autocompleteMatches.map((c) => (
                  <button
                    key={c.email}
                    type="button"
                    onMouseDown={() => {
                      const parts = to.split(",");
                      parts[parts.length - 1] = ` ${c.email}`;
                      setTo(parts.join(",").replace(/^\s+/, ""));
                    }}
                    className="w-full text-left px-3 py-1.5 rounded-xl hover:bg-[#f1effe] text-xs flex items-center justify-between cursor-pointer"
                  >
                    <span className="font-bold text-[#18181b]">{c.name}</span>
                    <span className="text-[#64748b]">{c.email}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {showCcBcc && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Cc (separados por vírgula)"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs outline-none"
              />
              <input
                type="text"
                placeholder="Cco / Bcc (separados por vírgula)"
                value={bcc}
                onChange={(e) => setBcc(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
              Assunto *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Proposta Comercial - SumiOS"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm outline-none"
            />
          </div>

          {/* Barra rápida de Templates & Assinatura */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-xs font-bold text-[#475569] hover:text-[#6c63ff] flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Modelos ({templates.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSignatureEditor((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-xs font-bold text-[#475569] hover:text-[#6c63ff] flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Assinatura</span>
            </button>
          </div>

          {showTemplates && (
            <div className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    className="px-3 py-1 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-xs font-semibold text-[#18181b] cursor-pointer"
                  >
                    {t.title}
                  </button>
                ))}
                {templates.length === 0 && (
                  <span className="text-xs text-[#64748b]">Nenhum modelo salvo ainda.</span>
                )}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newTplTitle}
                  onChange={(e) => setNewTplTitle(e.target.value)}
                  placeholder="Salvar texto atual como modelo (ex: Follow-up)"
                  className="flex-1 bg-white border border-[#eef0f6] rounded-full px-3 py-1.5 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveTemplate}
                  className="px-3 py-1.5 rounded-full bg-[#6c63ff] text-white text-xs font-bold cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </div>
          )}

          {showSignatureEditor && (
            <div className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-2">
              <textarea
                rows={3}
                value={sigText}
                onChange={(e) => setSigText(e.target.value)}
                placeholder="Sua assinatura automática..."
                className="w-full bg-white border border-[#eef0f6] rounded-xl p-2.5 text-xs outline-none resize-none"
              />
              <button
                type="button"
                onClick={handleSaveSignature}
                className="px-3 py-1.5 rounded-full bg-[#6c63ff] text-white text-xs font-bold cursor-pointer"
              >
                Salvar assinatura da conta
              </button>
            </div>
          )}

          <div>
            <textarea
              required
              rows={6}
              placeholder="Escreva sua mensagem aqui (suporta {{contato.nome}}, {{contato.empresa}}, {{negocio.valor}}, {{usuario.nome}})..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onPaste={handlePaste}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-[22px] p-4 text-sm outline-none resize-none leading-relaxed"
            />
          </div>

          {attachments.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#64748b]">
                <span>Anexos ({attachments.length})</span>
                <span className={totalBase64Bytes > MAX_GMAIL_ENCODED_BYTES ? "text-red-600" : ""}>
                  {(totalBase64Bytes / (1024 * 1024)).toFixed(1)} / 25 MB (com Base64)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#f1effe] border border-[#e5e0fe] text-xs"
                  >
                    <Paperclip className="w-3 h-3 text-[#6c63ff]" />
                    <span className="max-w-[140px] truncate font-medium">{att.filename}</span>
                    <span className="text-[10px] text-[#64748b]">({att.size})</span>
                    {(att.mimeType.includes("image") || att.mimeType.includes("pdf")) && (
                      <button
                        type="button"
                        onClick={() => setPreviewAtt(att)}
                        title="Pré-visualizar"
                        className="text-[#6c63ff] hover:text-[#4c1d95] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#64748b] hover:text-red-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewAtt && (
            <div className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Preview: {previewAtt.filename}</span>
                <button type="button" onClick={() => setPreviewAtt(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {previewAtt.mimeType.includes("image") ? (
                <img
                  src={`data:${previewAtt.mimeType};base64,${previewAtt.content}`}
                  alt={previewAtt.filename}
                  className="max-h-56 rounded-xl object-contain mx-auto"
                />
              ) : (
                <iframe
                  src={`data:${previewAtt.mimeType};base64,${previewAtt.content}`}
                  className="w-full h-56 rounded-xl border border-[#eef0f6]"
                  title={previewAtt.filename}
                />
              )}
            </div>
          )}

          {showSchedule && (
            <div className="flex items-center gap-2 p-3 rounded-2xl bg-[#f1effe]">
              <Clock className="w-4 h-4 text-[#6c63ff]" />
              <span className="text-xs font-bold text-[#1e1b4b]">Agendar para:</span>
              <input
                type="datetime-local"
                value={scheduleDateTime}
                onChange={(e) => setScheduleDateTime(e.target.value)}
                className="flex-1 bg-white rounded-full px-3 py-1.5 text-xs outline-none border border-[#e2defc]"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#eef0f6]">
            <div className="flex items-center gap-2">
              <input
                type="file"
                multiple
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-semibold cursor-pointer"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Anexar</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSchedule((v) => !v)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer ${
                  showSchedule ? "bg-[#f1effe] text-[#6c63ff]" : "bg-[#f4f5f9] hover:bg-[#e2e8f0]"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Agendar</span>
              </button>
              <select
                value={followUpHours}
                onChange={(e) => setFollowUpHours(e.target.value)}
                title="Me lembrar se não houver resposta"
                className="px-3 py-2 rounded-full bg-[#f4f5f9] text-xs font-semibold text-[#475569] outline-none cursor-pointer"
              >
                <option value="">Sem lembrete</option>
                <option value="24">Lembrar em 24h</option>
                <option value="48">Lembrar em 48h</option>
                <option value="72">Lembrar em 3 dias</option>
                <option value="168">Lembrar em 7 dias</option>
              </select>
              <button
                type="button"
                onClick={() => setTrackingEnabled((v) => !v)}
                title="Rastrear aberturas e cliques"
                className={`px-3 py-2 rounded-full text-xs font-semibold cursor-pointer ${
                  trackingEnabled ? "bg-[#d8f3e5] text-[#14532d]" : "bg-[#f4f5f9] text-[#64748b]"
                }`}
              >
                {trackingEnabled ? "Rastreio ON" : "Rastreio OFF"}
              </button>
              {draftId && (
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  title="Descartar rascunho"
                  className="p-2 rounded-full bg-[#f4f5f9] hover:bg-red-50 text-[#64748b] hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <Button variant="ghost" type="button" onClick={onClose}>
                Fechar
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={isSending}
                icon={
                  isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                  ) : (
                    <Send className="w-4 h-4 text-white" strokeWidth={2.4} />
                  )
                }
              >
                {isSending
                  ? "Enviando..."
                  : showSchedule && scheduleDateTime
                  ? "Agendar envio"
                  : "Enviar E-mail"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
