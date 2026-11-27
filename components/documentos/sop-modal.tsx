"use client";

import React, { useState, useEffect } from "react";
import { X, Plus, Trash2, FileText, AlertTriangle } from "lucide-react";
import { SOPItem, SOPCategory } from "./types";
import { Button } from "@/components/ui/button";

interface SOPModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (sop: Omit<SOPItem, "id" | "updatedAt"> & { id?: string }) => void;
  sopToEdit?: SOPItem | null;
  categories: SOPCategory[];
}

export const SOPModal: React.FC<SOPModalProps> = ({
  isOpen,
  onClose,
  onSave,
  sopToEdit,
  categories,
}) => {
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [estimatedTime, setEstimatedTime] = useState("30 min");
  const [areaTag, setAreaTag] = useState("Operacional");
  const [tagColor, setTagColor] = useState<"lavender" | "mint" | "ice" | "amber" | "coral">("lavender");
  const [description, setDescription] = useState("");
  const [alertNote, setAlertNote] = useState("");
  const [steps, setSteps] = useState<string[]>([""]);

  useEffect(() => {
    if (sopToEdit) {
      setTitle(sopToEdit.title);
      setCategoryId(sopToEdit.categoryId);
      setEstimatedTime(sopToEdit.estimatedTime);
      setAreaTag(sopToEdit.areaTag);
      setTagColor(sopToEdit.tagColor);
      setDescription(sopToEdit.description);
      setAlertNote(sopToEdit.alertNote || "");
      setSteps(sopToEdit.steps.map((s) => s.text));
    } else {
      setTitle("");
      setCategoryId(categories[0]?.id || "vendas");
      setEstimatedTime("30 min");
      setAreaTag("Operacional");
      setTagColor("lavender");
      setDescription("");
      setAlertNote("");
      setSteps([""]);
    }
  }, [sopToEdit, categories, isOpen]);

  if (!isOpen) return null;

  const handleAddStep = () => {
    setSteps([...steps, ""]);
  };

  const handleStepChange = (index: number, val: string) => {
    const updated = [...steps];
    updated[index] = val;
    setSteps(updated);
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length === 1) return;
    setSteps(steps.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const filteredSteps = steps
      .filter((s) => s.trim().length > 0)
      .map((text, idx) => ({
        id: `step-${idx + 1}-${Date.now()}`,
        text: text.trim(),
        completed: false,
      }));

    onSave({
      id: sopToEdit?.id,
      title: title.trim(),
      categoryId: categoryId || categories[0]?.id || "vendas",
      estimatedTime: estimatedTime.trim() || "15 min",
      areaTag: areaTag.trim() || "Geral",
      tagColor,
      description: description.trim(),
      alertNote: alertNote.trim() || undefined,
      steps: filteredSteps,
    });

    onClose();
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
            <div className="w-10 h-10 rounded-full bg-[#d8f3e5] text-[#14532d] flex items-center justify-center shadow-2xs">
              <FileText className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                {sopToEdit ? "Editar SOP de Processo" : "Novo SOP de Processo"}
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Documente o fluxo passo a passo para manter a consistência do estúdio.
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
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Título do Procedimento *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Script de Proposta Comercial & Fechamento"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Categoria de Processo
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none transition-all"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Tempo Estimado
              </label>
              <input
                type="text"
                placeholder="ex: 20 min, 1h"
                value={estimatedTime}
                onChange={(e) => setEstimatedTime(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Tag de Área
              </label>
              <input
                type="text"
                placeholder="ex: Comercial, Onboarding, Financeiro"
                value={areaTag}
                onChange={(e) => setAreaTag(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Cor da Tag
              </label>
              <select
                value={tagColor}
                onChange={(e) => setTagColor(e.target.value as any)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none transition-all"
              >
                <option value="lavender">Lavanda (Padrão)</option>
                <option value="mint">Menta (Sucesso/Pronto)</option>
                <option value="ice">Azul Gelo (Andamento)</option>
                <option value="amber">Âmbar (Atenção/Revisão)</option>
                <option value="coral">Coral (Crítico)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Objetivo & Contexto do Procedimento
            </label>
            <textarea
              rows={2}
              placeholder="ex: Roteiro obrigatório antes de enviar proposta para garantir taxa de conversão acima de 50%."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-[20px] p-4 text-xs sm:text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all resize-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span>Aviso de Atenção / Regra Inegociável (Opcional)</span>
            </label>
            <input
              type="text"
              placeholder="ex: Nunca enviar PDF de proposta sem antes realizar a call de apresentação de 15 minutos."
              value={alertNote}
              onChange={(e) => setAlertNote(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          {/* Checklist Steps */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider">
                Passos Operacionais (Checklist Interativo)
              </label>
              <button
                type="button"
                onClick={handleAddStep}
                className="text-xs font-bold text-[#6c63ff] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar passo</span>
              </button>
            </div>

            <div className="space-y-2">
              {steps.map((step, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#f1effe] text-xs text-[#6c63ff] flex items-center justify-center font-bold shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    required
                    placeholder={`Passo ${idx + 1}`}
                    value={step}
                    onChange={(e) => handleStepChange(idx, e.target.value)}
                    className="flex-1 bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs sm:text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
                  />
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(idx)}
                      className="w-7 h-7 rounded-full text-[#94a3b8] hover:text-red-500 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} type="button">
              Cancelar
            </Button>
            <Button variant="primary" size="sm" type="submit">
              {sopToEdit ? "Salvar SOP" : "Criar SOP"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
