"use client";

import React, { useState, useEffect } from "react";
import { X, Trash2 } from "lucide-react";
import { Lead, Column } from "./types";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface LeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (lead: Omit<Lead, "id" | "updatedAt"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  leadToEdit?: Lead | null;
  columns: Column[];
  defaultColumnId?: string;
  defaultClientName?: string;
}

const SOURCES = [
  "WhatsApp",
  "Instagram",
  "Indicação",
  "LinkedIn",
  "Site",
  "Outro",
];

export const LeadModal: React.FC<LeadModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  leadToEdit,
  columns,
  defaultColumnId,
  defaultClientName,
}) => {
  const confirm = useConfirm();
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [value, setValue] = useState("");
  const [columnId, setColumnId] = useState("");
  const [source, setSource] = useState("WhatsApp");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (leadToEdit) {
      setTitle(leadToEdit.title);
      setClientName(leadToEdit.clientName);
      setValue(leadToEdit.value ? leadToEdit.value.toString() : "");
      setColumnId(leadToEdit.columnId);
      setSource(leadToEdit.source || "WhatsApp");
      setNotes(leadToEdit.notes || "");
    } else {
      setTitle("");
      setClientName(defaultClientName || "");
      setValue("");
      setColumnId(defaultColumnId || (columns[0]?.id ?? ""));
      setSource("WhatsApp");
      setNotes("");
    }
  }, [leadToEdit, defaultColumnId, defaultClientName, columns, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !clientName.trim()) return;

    const parsedValue = parseFloat(value.replace(/\D/g, "")) || 0;

    onSave({
      id: leadToEdit?.id,
      title: title.trim(),
      clientName: clientName.trim(),
      value: parsedValue,
      columnId: columnId || columns[0]?.id || "",
      source,
      notes: notes.trim(),
    });

    onClose();
  };

  const formatCurrency = (val: string) => {
    const clean = val.replace(/\D/g, "");
    if (!clean) return "";
    const num = parseInt(clean, 10);
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(num);
  };

  const handleValueChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    setValue(raw);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-lg bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in max-h-[90dvh] overflow-y-auto no-scrollbar text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
              {leadToEdit ? "Editar oportunidade" : "Nova oportunidade"}
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              {leadToEdit
                ? "Atualize o status, valor e anotações do lead."
                : "Cadastre alguém que te procurou para negociar."}
            </p>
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
          {/* Título do Projeto */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Projeto / Oportunidade *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Design de App Mobile, Redesign E-commerce"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          {/* Nome do Cliente */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Cliente / Contato *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Marcos Andrade, Studio Lumina"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          {/* Valor Estimado */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Valor Estimado (R$)
            </label>
            <div className="relative">
              <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#64748b]">
                R$
              </span>
              <input
                type="text"
                placeholder="ex: 8.000"
                value={value ? formatCurrency(value).replace("R$", "").trim() : ""}
                onChange={handleValueChange}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-12 pr-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all font-bold"
              />
            </div>
          </div>

          {/* Etapa do Pipeline */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Etapa do Funil
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {columns.map((col) => {
                const isSelected = columnId === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setColumnId(col.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-full text-xs font-semibold border transition-all text-left truncate cursor-pointer ${
                      isSelected
                        ? "bg-[#6c63ff] text-white border-[#6c63ff] shadow-sm"
                        : "bg-[#f8f9fc] text-[#475569] border-[#eef0f6] hover:text-[#18181b] hover:border-[#d8dce8]"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: isSelected
                          ? "#ffffff"
                          : col.dotColor.startsWith("#")
                          ? col.dotColor
                          : undefined,
                      }}
                    />
                    <span className="truncate">{col.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Origem do Lead */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Origem do Contato
            </label>
            <div className="flex flex-wrap gap-2">
              {SOURCES.map((src) => {
                const isSelected = source === src;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSource(src)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#d8f3e5] text-[#14532d] border-transparent font-bold"
                        : "bg-[#f8f9fc] text-[#475569] border-[#eef0f6] hover:text-[#18181b] hover:border-[#d8dce8]"
                    }`}
                  >
                    {src}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notas / Observações */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Anotações & Próximo Passo (Opcional)
            </label>
            <textarea
              rows={3}
              placeholder="ex: Cliente quer proposta até quinta-feira. Reunião de alinhamento agendada."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-[20px] p-4 text-xs sm:text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-between gap-3">
            {leadToEdit && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: "Tem certeza?",
                    description: "Deseja realmente excluir esta oportunidade?",
                    confirmLabel: "Sim, excluir",
                  });
                  if (ok) {
                    onDelete(leadToEdit.id);
                    onClose();
                  }
                }}
                className="text-xs font-semibold text-red-600 hover:underline flex items-center gap-1.5 px-3 py-2 rounded-full hover:bg-red-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} type="button">
                Cancelar
              </Button>
              <Button variant="primary" size="sm" type="submit">
                {leadToEdit ? "Salvar alterações" : "Criar oportunidade"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
