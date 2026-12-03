"use client";

import React, { useState, useEffect } from "react";
import { X, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectPill } from "@/components/ui/select-pill";
import {
  ClientItem,
  ClientStatus,
  CLIENT_SEGMENTS,
} from "./types";
import { normalizeAndValidateDocument } from "@/lib/clients/normalize";

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Omit<ClientItem, "id" | "createdAt" | "updatedAt">) => void | Promise<void>;
  clientToEdit?: ClientItem | null;
  duplicateConflict?: { field: string; existingClient: ClientItem } | null;
  errorMessage?: string | null;
  onOpenExisting?: (existing: ClientItem) => void;
  onMergeWithExisting?: (existing: ClientItem) => void;
}

function formatCpfCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export const ClientModal: React.FC<ClientModalProps> = ({
  isOpen,
  onClose,
  onSave,
  clientToEdit,
  duplicateConflict,
  errorMessage,
  onOpenExisting,
  onMergeWithExisting,
}) => {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [document, setDocument] = useState("");
  const [segment, setSegment] = useState(CLIENT_SEGMENTS[0]);
  const [status, setStatus] = useState<ClientStatus>("ativo");
  const [ownerName, setOwnerName] = useState("");
  const [originChannel, setOriginChannel] = useState("indicacao");
  const [tagsText, setTagsText] = useState("");
  const [manualBilled, setManualBilled] = useState("");
  const [notes, setNotes] = useState("");
  const [docError, setDocError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDocError(null);
    if (clientToEdit) {
      setName(clientToEdit.crmName || clientToEdit.name);
      setContact(clientToEdit.contact);
      setEmail(clientToEdit.email);
      setPhone(clientToEdit.phone);
      setDocument(clientToEdit.document || "");
      setSegment(clientToEdit.segment || CLIENT_SEGMENTS[0]);
      setStatus(clientToEdit.status);
      setOwnerName(clientToEdit.ownerName || "");
      setOriginChannel(clientToEdit.originChannel || "nao_informado");
      setTagsText((clientToEdit.tags || []).join(", "));
      setManualBilled(
        clientToEdit.manualBilled ? String(clientToEdit.manualBilled).replace(".", ",") : ""
      );
      setNotes(clientToEdit.notes || "");
    } else {
      setName("");
      setContact("");
      setEmail("");
      setPhone("");
      setDocument("");
      setSegment(CLIENT_SEGMENTS[0]);
      setStatus("ativo");
      setOwnerName("");
      setOriginChannel("indicacao");
      setTagsText("");
      setManualBilled("");
      setNotes("");
    }
  }, [isOpen, clientToEdit]);

  if (!isOpen) return null;

  const sanitizeCurrency = (raw: string) => {
    const cleaned = raw.replace(/[^\d,]/g, "");
    const idx = cleaned.indexOf(",");
    if (idx === -1) return cleaned;
    return `${cleaned.slice(0, idx)},${cleaned.slice(idx + 1).replace(/,/g, "").slice(0, 2)}`;
  };

  const formatCurrency = (val: string) => {
    if (!val) return "";
    const [intPart, decPart] = val.split(",");
    const formattedInt = intPart ? Number(intPart).toLocaleString("pt-BR") : "0";
    return decPart !== undefined ? `R$ ${formattedInt},${decPart}` : `R$ ${formattedInt}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const docCheck = normalizeAndValidateDocument(document);
    if (!docCheck.valid) {
      setDocError(docCheck.error || "Documento inválido.");
      return;
    }
    const numericBilled = manualBilled
      ? Math.max(0, Number(manualBilled.replace(",", ".")) || 0)
      : 0;

    onSave({
      name: name.trim(),
      crmName: name.trim(),
      contact: contact.trim() || name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      document: document.trim(),
      segment,
      status,
      ownerName: ownerName.trim(),
      originChannel: originChannel.trim() || "nao_informado",
      tags: tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      manualBilled: numericBilled,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />
      <div className="relative w-[calc(100vw-24px)] max-w-xl max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
              <Users className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                {clientToEdit ? "Editar Cliente" : "Novo Cliente"}
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Cadastre empresa, contato principal e informações comerciais.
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

        <form onSubmit={handleSubmit} className="space-y-4 pt-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Empresa / Cliente *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex: Studio Nova"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Contato Principal
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="ex: Lucas Albuquerque"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contato@empresa.com"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                WhatsApp / Telefone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+55 (11) 99999-9999"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Segmento
              </label>
              <SelectPill
                value={segment}
                onChange={setSegment}
                options={CLIENT_SEGMENTS.map((s) => ({ value: s, label: s }))}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Status
              </label>
              <SelectPill
                value={status}
                onChange={(val) => setStatus(val as ClientStatus)}
                options={[
                  { value: "ativo", label: "Ativo" },
                  { value: "negociacao", label: "Em negociação" },
                  { value: "pausado", label: "Pausado" },
                  { value: "inativo", label: "Inativo" },
                  { value: "arquivado", label: "Arquivado" },
                  { value: "bloqueado", label: "Bloqueado" },
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Faturamento Base
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={formatCurrency(manualBilled)}
                onChange={(e) => setManualBilled(sanitizeCurrency(e.target.value))}
                placeholder="R$ 0"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-sm font-semibold text-[#18181b] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              CNPJ / CPF (Opcional)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={document}
              onChange={(e) => {
                setDocument(formatCpfCnpj(e.target.value));
                setDocError(null);
              }}
              placeholder="000.000.000-00 ou 00.000.000/0001-00"
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
            />
            {docError && <p className="text-[11px] font-bold text-red-600 mt-1 px-2">{docError}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Responsável
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="ex: João Silva"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs sm:text-sm text-[#18181b] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Canal de Origem
              </label>
              <input
                type="text"
                value={originChannel}
                onChange={(e) => setOriginChannel(e.target.value)}
                placeholder="whatsapp, indicacao, meta_ads..."
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs sm:text-sm text-[#18181b] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Tags (vírgula)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="vip, recorrente"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs sm:text-sm text-[#18181b] outline-none"
              />
            </div>
          </div>

          {(errorMessage || duplicateConflict) && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
              <p className="font-bold">{errorMessage || "Possível cliente duplicado detectado."}</p>
              {duplicateConflict?.existingClient && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white/80 p-2.5 rounded-xl">
                  <span className="font-semibold">
                    Existente: {duplicateConflict.existingClient.name} ({duplicateConflict.existingClient.phone || duplicateConflict.existingClient.email})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onOpenExisting && (
                      <button
                        type="button"
                        onClick={() => onOpenExisting(duplicateConflict.existingClient)}
                        className="px-2.5 py-1 rounded-full bg-[#6c63ff] text-white font-bold cursor-pointer"
                      >
                        Abrir existente
                      </button>
                    )}
                    {onMergeWithExisting && clientToEdit && (
                      <button
                        type="button"
                        onClick={() => onMergeWithExisting(duplicateConflict.existingClient)}
                        className="px-2.5 py-1 rounded-full bg-[#18181b] text-white font-bold cursor-pointer"
                      >
                        Mesclar
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Observações / Histórico
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferências do cliente, escopo recorrente, links úteis..."
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" size="sm" type="submit">
              {clientToEdit ? "Salvar Alterações" : "Cadastrar Cliente"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
