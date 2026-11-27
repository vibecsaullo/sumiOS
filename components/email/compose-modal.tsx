"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Send, Mail, Loader2, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectedAccountSummary } from "@/lib/email/types";

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  accounts?: ConnectedAccountSummary[];
  activeAccountEmail?: string;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
}

interface LocalAttachment {
  filename: string;
  mimeType: string;
  size: string;
  content: string; // base64
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  accounts = [],
  activeAccountEmail,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
}) => {
  const [fromAccount, setFromAccount] = useState(activeAccountEmail || "");
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [attachments, setAttachments] = useState<LocalAttachment[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setFromAccount(activeAccountEmail || accounts[0]?.email || "");
      setTo(initialTo);
      setSubject(initialSubject);
      setBody(initialBody);
      setAttachments([]);
      setErrorMsg(null);
    }
  }, [isOpen, activeAccountEmail, accounts, initialTo, initialSubject, initialBody]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        const base64Data = result.split(",")[1] || result;
        const sizeStr =
          file.size > 1024 * 1024
            ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.round(file.size / 1024)} KB`;

        setAttachments((prev) => [
          ...prev,
          {
            filename: file.name,
            mimeType: file.type || "application/octet-stream",
            size: sizeStr,
            content: base64Data,
          },
        ]);
      };
      reader.readAsDataURL(file);
    });

    e.target.value = "";
  };

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim() || !subject.trim() || !body.trim()) {
      setErrorMsg("Preencha todos os campos obrigatórios.");
      return;
    }

    setIsSending(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAccount,
          to: to.trim(),
          subject: subject.trim(),
          body: body.trim(),
          attachments: attachments.map((a) => ({
            filename: a.filename,
            mimeType: a.mimeType,
            content: a.content,
          })),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Erro ao disparar mensagem");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Falha ao enviar e-mail. Verifique a conexão.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-xl bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in max-h-[90dvh] overflow-y-auto no-scrollbar text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center shadow-2xs">
              <Mail className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                Nova Mensagem
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Envio direto via API oficial do seu provedor conectado.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          {errorMsg && (
            <div className="p-3.5 rounded-[16px] bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Account Selector (if multiple accounts) */}
          {accounts.length > 1 && (
            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Enviar como
              </label>
              <select
                value={fromAccount}
                onChange={(e) => setFromAccount(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none transition-all"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.email}>
                    {acc.email} ({acc.provider === "google" ? "Gmail" : "Outlook"})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Para (Destinatário) *
            </label>
            <input
              type="email"
              required
              placeholder="cliente@empresa.com"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Assunto *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Proposta Comercial Atualizada - SumiOS"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Mensagem *
            </label>
            <textarea
              required
              rows={5}
              placeholder="Escreva sua mensagem aqui..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-[22px] p-4 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all resize-none leading-relaxed"
            />
          </div>

          {/* Attached Files List */}
          {attachments.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                Arquivos Anexados ({attachments.length})
              </label>
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#f1effe] border border-[#e5e0fe] text-xs text-[#18181b]"
                  >
                    <Paperclip className="w-3 h-3 text-[#6c63ff]" />
                    <span className="max-w-[140px] truncate font-medium">{att.filename}</span>
                    <span className="text-[10px] text-[#64748b]">({att.size})</span>
                    <button
                      type="button"
                      onClick={() => removeAttachment(idx)}
                      className="w-4 h-4 rounded-full hover:text-red-500 flex items-center justify-center cursor-pointer ml-1"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="pt-3 border-t border-[#eef0f6] flex items-center justify-between">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-xs font-semibold text-[#18181b] transition-all cursor-pointer select-none"
            >
              <Paperclip className="w-3.5 h-3.5 text-[#6c63ff]" />
              <span>Anexar arquivos</span>
            </button>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={onClose}
                disabled={isSending}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="sm"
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
                {isSending ? "Enviando..." : "Enviar e-mail"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
