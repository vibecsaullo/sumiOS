"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  X,
  Mail,
  Phone,
  Building2,
  Edit3,
  Trash2,
  MessageCircle,
  FolderKanban,
  FileText,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectPill } from "@/components/ui/select-pill";
import { StudioProject, STUDIO_COLUMNS, formatBRL } from "@/components/estudio/types";
import {
  ClientItem,
  ClientStatus,
  CLIENT_STATUS_META,
  formatClientBRL,
} from "./types";

interface ClientDetailsModalProps {
  client: ClientItem | null;
  onClose: () => void;
  onEdit: (client: ClientItem) => void;
  onDelete: (client: ClientItem) => void;
  onStatusChange: (id: string, status: ClientStatus) => void;
  linkedProjects: StudioProject[];
  linkedContractsCount: number;
  totalBilled: number;
}

export const ClientDetailsModal: React.FC<ClientDetailsModalProps> = ({
  client,
  onClose,
  onEdit,
  onDelete,
  onStatusChange,
  linkedProjects,
  linkedContractsCount,
  totalBilled,
}) => {
  const router = useRouter();

  if (!client) return null;

  const statusMeta = CLIENT_STATUS_META[client.status];

  const handleOpenWhatsApp = () => {
    try {
      sessionStorage.setItem(
        "@sumios:whatsapp-draft",
        `Olá, ${client.contact || client.name}! Tudo bem?`
      );
    } catch {}
    onClose();
    router.push("/whatsapp");
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />
      <div className="relative w-[calc(100vw-24px)] max-w-2xl max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b] space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#f1effe] text-[#6c63ff] font-extrabold text-base flex items-center justify-center shrink-0">
              {client.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xl font-extrabold text-[#18181b] truncate">
                  {client.name}
                </h3>
                <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
              </div>
              <p className="text-xs text-[#64748b] mt-0.5">
                {client.contact} · {client.segment}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contact Info + Status Switch */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] flex items-center gap-1">
              <Mail className="w-3 h-3" /> E-mail
            </span>
            <p className="text-xs font-semibold text-[#18181b] truncate">
              {client.email || "Não informado"}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] flex items-center gap-1">
              <Phone className="w-3 h-3" /> Telefone
            </span>
            <p className="text-xs font-semibold text-[#18181b] truncate">
              {client.phone || "Não informado"}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] flex items-center gap-1">
              <Building2 className="w-3 h-3" /> Faturamento Total
            </span>
            <p className="text-sm font-extrabold text-[#14532d]">
              {formatClientBRL(totalBilled)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Alterar Status
            </label>
            <SelectPill
              value={client.status}
              onChange={(val) => onStatusChange(client.id, val as ClientStatus)}
              options={[
                { value: "ativo", label: "Ativo" },
                { value: "negociacao", label: "Em negociação" },
                { value: "pausado", label: "Pausado" },
                { value: "inativo", label: "Inativo" },
              ]}
            />
          </div>

          {client.document && (
            <div className="p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6]">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] block">
                CNPJ / CPF
              </span>
              <span className="text-xs font-bold text-[#18181b]">{client.document}</span>
            </div>
          )}
        </div>

        {/* Linked Projects */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#64748b] flex items-center gap-1.5">
              <FolderKanban className="w-3.5 h-3.5 text-[#6c63ff]" />
              <span>Projetos Vinculados ({linkedProjects.length})</span>
            </h4>
            <Link
              href="/estudio"
              className="text-xs font-bold text-[#6c63ff] hover:underline flex items-center gap-1"
            >
              <span>Abrir Estúdio</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {linkedProjects.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[#f8f9fc] border border-dashed border-[#cbd5e1] text-xs text-[#64748b] text-center">
              Nenhum projeto vinculado ainda a {client.name}.
            </div>
          ) : (
            <div className="space-y-2">
              {linkedProjects.map((proj) => {
                const col = STUDIO_COLUMNS.find((c) => c.id === proj.columnId);
                return (
                  <div
                    key={proj.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#18181b] truncate">{proj.title}</p>
                      <span className="text-[11px] text-[#64748b]">{col?.title}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#d8f3e5] text-[#14532d] text-xs font-extrabold shrink-0">
                      {formatBRL(proj.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Contracts summary + Notes */}
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] text-xs">
          <span className="flex items-center gap-2 font-semibold text-[#475569]">
            <FileText className="w-4 h-4 text-[#6c63ff]" />
            <span>Contratos vinculados: {linkedContractsCount}</span>
          </span>
          <Link href="/contratos" className="font-bold text-[#6c63ff] hover:underline">
            Ver Contratos
          </Link>
        </div>

        {client.notes && (
          <div className="p-4 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8]">
              Observações
            </span>
            <p className="text-xs text-[#475569] whitespace-pre-wrap leading-relaxed">
              {client.notes}
            </p>
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef0f6]">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="!text-red-500 hover:!bg-red-50"
              onClick={() => onDelete(client)}
              icon={<Trash2 className="w-3.5 h-3.5" />}
            >
              Excluir
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onEdit(client);
              }}
              icon={<Edit3 className="w-3.5 h-3.5" />}
            >
              Editar
            </Button>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={handleOpenWhatsApp}
            icon={<MessageCircle className="w-4 h-4 text-white" />}
          >
            Conversar no WhatsApp
          </Button>
        </div>
      </div>
    </div>
  );
};
