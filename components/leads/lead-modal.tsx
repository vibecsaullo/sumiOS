"use client";

import React, { useState, useEffect } from "react";
import { X, Trash2, DollarSign, User, FileText, Tag, ArrowRight } from "lucide-react";
import { Lead, Column } from "./types";
import { Button } from "@/components/ui/button";

interface LeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (lead: Omit<Lead, "id" | "updatedAt"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  leadToEdit?: Lead | null;
  columns: Column[];
  defaultColumnId?: string;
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
}) => {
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
      setClientName("");
      setValue("");
      setColumnId(defaultColumnId || (columns[0]?.id ?? ""));
      setSource("WhatsApp");
      setNotes("");
    }
  }, [leadToEdit, defaultColumnId, columns, isOpen]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-lg bg-[#18191e] border border-white/[0.12] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in max-h-[90dvh] overflow-y-auto no-scrollbar">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-white/[0.08]">
          <div>
            <h3 className="text-xl font-bold text-white tracking-tight">
              {leadToEdit ? "Editar oportunidade" : "Nova oportunidade"}
            </h3>
            <p className="text-xs text-[#a1a1aa] mt-0.5">
              {leadToEdit
                ? "Atualize o status, valor e anotações do lead."
                : "Cadastre alguém que te procurou para negociar."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          {/* Título do Projeto */}
          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
              Projeto / Oportunidade *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Design de App Mobile, Redesign E-commerce"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-full px-5 py-2.5 text-sm text-white placeholder-[#71717a] outline-none transition-all"
            />
          </div>

          {/* Nome do Cliente */}
          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
              Cliente / Contato *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Marcos Andrade, Studio Lumina"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-full px-5 py-2.5 text-sm text-white placeholder-[#71717a] outline-none transition-all"
            />
          </div>

          {/* Valor Estimado */}
          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
              Valor Estimado (R$)
            </label>
            <div className="relative">
              <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#71717a]">
                R$
              </span>
              <input
                type="text"
                placeholder="ex: 8.000"
                value={value ? formatCurrency(value).replace("R$", "").trim() : ""}
                onChange={handleValueChange}
                className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-full pl-12 pr-5 py-2.5 text-sm text-white placeholder-[#71717a] outline-none transition-all font-semibold"
              />
            </div>
          </div>

          {/* Etapa do Pipeline */}
          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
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
                    className={`flex items-center gap-2 px-3 py-2 rounded-full text-xs font-semibold border transition-all text-left truncate ${
                      isSelected
                        ? "bg-white text-[#131316] border-white shadow-sm"
                        : "bg-[#131316] text-[#a1a1aa] border-white/[0.08] hover:text-white hover:border-white/20"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: col.dotColor.startsWith("#")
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
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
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
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                      isSelected
                        ? "bg-pastel-mint text-pastel-mint-text border-transparent"
                        : "bg-[#131316] text-[#a1a1aa] border-white/[0.08] hover:text-white hover:border-white/20"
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
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
              Anotações & Próximo Passo (Opcional)
            </label>
            <textarea
              rows={3}
              placeholder="ex: Cliente quer proposta até quinta-feira. Reunião de alinhamento agendada."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-[20px] p-4 text-xs sm:text-sm text-white placeholder-[#71717a] outline-none transition-all resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
            {leadToEdit && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  if (confirm("Deseja realmente excluir esta oportunidade?")) {
                    onDelete(leadToEdit.id);
                    onClose();
                  }
                }}
                className="text-xs font-semibold text-pastel-coral-accent hover:underline flex items-center gap-1.5 px-3 py-2 rounded-full hover:bg-pastel-coral/10 transition-colors cursor-pointer"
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
