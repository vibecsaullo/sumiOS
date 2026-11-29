"use client";

import React from "react";
import { X, BookOpen, Plus, CheckCircle2, Clock } from "lucide-react";
import {
  PROJECT_TEMPLATES,
  ProjectTemplate,
  PROJECT_TYPE_LABELS,
  formatBRL,
} from "./types";

interface TemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (template: ProjectTemplate) => void;
}

export const TemplatesModal: React.FC<TemplatesModalProps> = ({
  isOpen,
  onClose,
  onSelectTemplate,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />
      <div className="relative w-[calc(100vw-24px)] max-w-3xl max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
              <BookOpen className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                Modelos de Projeto
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Escolha um modelo pronto com entregáveis e prazo sugerido.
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-5">
          {PROJECT_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-[22px] border border-[#eef0f6] bg-[#f8f9fc]/60 hover:bg-white hover:border-[#6c63ff]/40 p-5 flex flex-col justify-between transition-all shadow-2xs hover:shadow-md"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${tpl.badgeColor}`}>
                    {PROJECT_TYPE_LABELS[tpl.projectType]}
                  </span>
                  <span className="text-xs font-extrabold text-[#18181b]">
                    {formatBRL(tpl.suggestedAmount)}
                  </span>
                </div>

                <div>
                  <h4 className="text-base font-bold text-[#18181b]">{tpl.title}</h4>
                  <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                    {tpl.description}
                  </p>
                </div>

                <div className="space-y-1.5 pt-1">
                  {tpl.deliverables.map((d, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs text-[#475569]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
                      <span className="truncate">{d}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-[#eef0f6] flex items-center justify-between">
                <span className="flex items-center gap-1 text-[11px] font-semibold text-[#64748b]">
                  <Clock className="w-3.5 h-3.5" />
                  <span>~{tpl.estimatedDays} dias</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTemplate(tpl);
                    onClose();
                  }}
                  className="px-4 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
                  <span>Usar modelo</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
