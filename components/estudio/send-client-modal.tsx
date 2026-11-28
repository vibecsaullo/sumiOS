"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { X, Send, Copy, Check, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StudioProject, STUDIO_COLUMNS, formatBRL } from "./types";

interface SendClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: StudioProject[];
  initialProjectId?: string | null;
}

export const SendClientModal: React.FC<SendClientModalProps> = ({
  isOpen,
  onClose,
  projects,
  initialProjectId,
}) => {
  const [selectedId, setSelectedId] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialProjectId && projects.some((p) => p.id === initialProjectId)) {
      setSelectedId(initialProjectId);
    } else if (projects.length > 0) {
      setSelectedId(projects[0].id);
    }
    setCopied(false);
  }, [isOpen, initialProjectId, projects]);

  const project = useMemo(
    () => projects.find((p) => p.id === selectedId) || projects[0] || null,
    [projects, selectedId]
  );

  const summaryText = useMemo(() => {
    if (!project) return "";
    const stage = STUDIO_COLUMNS.find((c) => c.id === project.columnId)?.title || project.columnId;
    const totalDeliv = project.deliverables.length;
    const doneDeliv = project.deliverables.filter((d) => d.done).length;
    const progressLine =
      totalDeliv > 0
        ? `Progresso: ${doneDeliv}/${totalDeliv} entregáveis concluídos (${Math.round((doneDeliv / totalDeliv) * 100)}%)`
        : `Etapa atual: ${stage}`;
    const dueFormatted = project.dueDate
      ? project.dueDate.split("-").reverse().join("/")
      : "A definir";

    return `Olá, ${project.clientName}! Passando para atualizar o andamento do projeto *${project.title}*:\n\n• Etapa: ${stage}\n• ${progressLine}\n• Previsão de entrega: ${dueFormatted}\n• Valor: ${formatBRL(project.amount)}\n\nQualquer dúvida estou por aqui!`;
  }, [project]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />
      <div className="relative w-[calc(100vw-24px)] max-w-lg bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b] space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
              <Send className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#18181b]">
                Enviar Atualização ao Cliente
              </h3>
              <p className="text-xs text-[#64748b]">
                Gere o resumo de status do projeto para compartilhar.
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

        {projects.length === 0 ? (
          <p className="text-xs text-[#64748b] text-center py-6">
            Crie um projeto primeiro para enviar atualizações ao cliente.
          </p>
        ) : (
          <>
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Selecionar Projeto
              </label>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-sm text-[#18181b] outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} — {p.clientName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Mensagem Pronta
              </label>
              <textarea
                rows={7}
                readOnly
                value={summaryText}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl p-4 text-xs text-[#18181b] leading-relaxed outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Fechar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopy}
                icon={copied ? <Check className="w-4 h-4 text-[#16a34a]" /> : <Copy className="w-4 h-4" />}
              >
                {copied ? "Copiado!" : "Copiar mensagem"}
              </Button>
              <Link href="/whatsapp">
                <Button
                  variant="primary"
                  size="sm"
                  icon={<MessageCircle className="w-4 h-4 text-white" />}
                >
                  Abrir WhatsApp
                </Button>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
