"use client";

import React, { useState, useEffect } from "react";
import { X, Trash2, Check } from "lucide-react";
import { Column } from "./types";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface ColumnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (col: Omit<Column, "id" | "order"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  columnToEdit?: Column | null;
  leadsCount?: number;
}

const COLOR_PRESETS = [
  { label: "Lavanda", hex: "#6c63ff" },
  { label: "Azul", hex: "#0284c7" },
  { label: "Ciano", hex: "#06b6d4" },
  { label: "Amarelo", hex: "#f59e0b" },
  { label: "Laranja", hex: "#ff6b3d" },
  { label: "Coral", hex: "#e11d48" },
  { label: "Verde", hex: "#16a34a" },
  { label: "Rosa", hex: "#ec4899" },
  { label: "Escuro", hex: "#1e1f26" },
];

export const ColumnModal: React.FC<ColumnModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  columnToEdit,
  leadsCount = 0,
}) => {
  const confirm = useConfirm();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [dotColor, setDotColor] = useState("#6c63ff");

  const lastColInitRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      lastColInitRef.current = null;
      return;
    }
    const initKey = columnToEdit?.id || "__new_col__";
    if (lastColInitRef.current === initKey) return;
    lastColInitRef.current = initKey;
    if (columnToEdit) {
      setTitle(columnToEdit.title);
      setSubtitle(columnToEdit.subtitle);
      setDotColor(columnToEdit.dotColor);
    } else {
      setTitle("");
      setSubtitle("");
      setDotColor("#6c63ff");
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
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-md max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
              {columnToEdit ? "Editar etapa" : "Nova etapa do pipeline"}
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Personalize o nome, subtítulo e cor do marcador.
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
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Nome da Etapa *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Qualificação, Reunião agendada"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Subtítulo Explicativo
            </label>
            <input
              type="text"
              placeholder="ex: Alguém te procurou, A bola está com ela"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-2">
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
                    className="relative w-8 h-8 rounded-full border border-black/10 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                    style={{ backgroundColor: col.hex }}
                  >
                    {isSelected && (
                      <Check
                        className="w-4 h-4 text-white"
                        strokeWidth={2.5}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-between gap-3">
            {columnToEdit && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: "Tem certeza?",
                    description:
                      leadsCount > 0
                        ? `Esta etapa possui ${leadsCount} lead(s). Ao excluí-la, esses leads serão removidos.`
                        : "Deseja realmente excluir esta etapa?",
                    confirmLabel: "Sim, excluir",
                  });
                  if (!ok) return;
                  onDelete(columnToEdit.id);
                  onClose();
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
                {columnToEdit ? "Salvar" : "Criar etapa"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
