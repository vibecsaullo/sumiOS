"use client";

import React, { useState, useEffect } from "react";
import { X, Trash2, Check } from "lucide-react";
import { Column } from "./types";
import { Button } from "@/components/ui/button";

interface ColumnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (col: Omit<Column, "id" | "order"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  columnToEdit?: Column | null;
  leadsCount?: number;
}

const COLOR_PRESETS = [
  { label: "Roxo", hex: "#7c5cfc" },
  { label: "Azul", hex: "#0284c7" },
  { label: "Ciano", hex: "#06b6d4" },
  { label: "Amarelo", hex: "#ffd236" },
  { label: "Laranja", hex: "#f97316" },
  { label: "Coral", hex: "#e11d48" },
  { label: "Verde", hex: "#16a34a" },
  { label: "Rosa", hex: "#ec4899" },
  { label: "Branco", hex: "#ffffff" },
];

export const ColumnModal: React.FC<ColumnModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  columnToEdit,
  leadsCount = 0,
}) => {
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [dotColor, setDotColor] = useState("#7c5cfc");

  useEffect(() => {
    if (columnToEdit) {
      setTitle(columnToEdit.title);
      setSubtitle(columnToEdit.subtitle);
      setDotColor(columnToEdit.dotColor);
    } else {
      setTitle("");
      setSubtitle("");
      setDotColor("#7c5cfc");
    }
  }, [columnToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    onSave({
      id: columnToEdit?.id,
      title: title.trim(),
      subtitle: subtitle.trim() || "Etapa do funil",
      dotColor,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-md max-h-[90dvh] overflow-y-auto no-scrollbar bg-[#18191e] border border-white/[0.12] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-white/[0.08]">
          <div>
            <h3 className="text-xl font-bold text-white tracking-tight">
              {columnToEdit ? "Editar etapa" : "Nova etapa do pipeline"}
            </h3>
            <p className="text-xs text-[#a1a1aa] mt-0.5">
              Personalize o nome, subtítulo e cor do marcador.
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
          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
              Nome da Etapa *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Qualificação, Reunião agendada"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-full px-5 py-2.5 text-sm text-white placeholder-[#71717a] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
              Subtítulo Explicativo
            </label>
            <input
              type="text"
              placeholder="ex: Alguém te procurou, A bola está com ela"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-full px-5 py-2.5 text-sm text-white placeholder-[#71717a] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-2">
              Cor do Marcador
            </label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {COLOR_PRESETS.map((col) => {
                const isSelected = dotColor.toLowerCase() === col.hex.toLowerCase();
                return (
                  <button
                    key={col.hex}
                    type="button"
                    onClick={() => setDotColor(col.hex)}
                    title={col.label}
                    className="relative w-8 h-8 rounded-full border border-white/20 flex items-center justify-center transition-transform hover:scale-110 active:scale-95"
                    style={{ backgroundColor: col.hex }}
                  >
                    {isSelected && (
                      <Check
                        className={`w-4 h-4 ${
                          col.hex === "#ffffff" ? "text-black" : "text-white"
                        }`}
                        strokeWidth={2.5}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
            {columnToEdit && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  if (leadsCount > 0) {
                    if (
                      !confirm(
                        `Esta etapa possui ${leadsCount} lead(s). Ao excluí-la, esses leads serão removidos. Deseja continuar?`
                      )
                    ) {
                      return;
                    }
                  } else {
                    if (!confirm("Deseja realmente excluir esta etapa?")) return;
                  }
                  onDelete(columnToEdit.id);
                  onClose();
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
                {columnToEdit ? "Salvar" : "Criar etapa"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
