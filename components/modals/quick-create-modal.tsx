"use client";

import React, { useEffect } from "react";
import {
  X,
  LayoutGrid,
  Share2,
  FileText,
  ClipboardList,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface QuickCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAction?: (actionId: string) => void;
}

export const QuickCreateModal: React.FC<QuickCreateModalProps> = ({
  isOpen,
  onClose,
  onSelectAction,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const actions = [
    {
      id: "project",
      title: "Novo Projeto",
      desc: "Prazo, etapas e dinheiro de um cliente reunidos.",
      icon: LayoutGrid,
      tag: "Mais comum",
      tagColor: "bg-pastel-mint text-pastel-mint-text",
    },
    {
      id: "lead",
      title: "Novo Lead",
      desc: "Cadastre alguém que te procurou para negociar.",
      icon: Share2,
      tag: "Comercial",
      tagColor: "bg-pastel-ice text-pastel-ice-text",
    },
    {
      id: "contract",
      title: "Novo Contrato",
      desc: "Assinado por link, com validade e sem impressora.",
      icon: FileText,
      tag: "Jurídico",
      tagColor: "bg-pastel-lavender text-pastel-lavender-text",
    },
    {
      id: "briefing",
      title: "Novo Briefing / Formulário",
      desc: "Perguntas que o cliente responde sem enrolar.",
      icon: ClipboardList,
      tag: "Coleta",
      tagColor: "bg-pastel-amber text-pastel-amber-text",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-[calc(100vw-24px)] max-w-xl max-h-[90dvh] overflow-y-auto no-scrollbar bg-[#18191e] border border-white/[0.12] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between pb-6 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white">
              <Sparkles className="w-5 h-5 text-white" strokeWidth={1.8} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-white tracking-tight">
                O que você quer criar?
              </h3>
              <p className="text-xs text-[#a1a1aa] mt-0.5">
                Escolha uma ação rápida para o seu estúdio.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Action Items List */}
        <div className="py-4 space-y-2.5">
          {actions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  onSelectAction?.(act.id);
                  onClose();
                }}
                className="w-full text-left p-4 rounded-[22px] bg-[#131316] hover:bg-[#22232a] border border-white/[0.06] hover:border-white/20 transition-all duration-200 flex items-center justify-between group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white group-hover:scale-105 transition-transform">
                    <Icon className="w-5 h-5 text-white" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[14.5px] text-white">
                        {act.title}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${act.tagColor}`}
                      >
                        {act.tag}
                      </span>
                    </div>
                    <p className="text-xs text-[#a1a1aa] mt-0.5 leading-relaxed">
                      {act.desc}
                    </p>
                  </div>
                </div>

                <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-[#71717a] group-hover:text-white group-hover:bg-white/10 transition-colors shrink-0">
                  <ArrowRight className="w-4 h-4" strokeWidth={1.8} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between text-xs text-[#71717a]">
          <span>Dica: você também pode arrastar arquivos direto pra tela.</span>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </div>
    </div>
  );
};
