"use client";

import React, { useEffect } from "react";
import { usePathname } from "next/navigation";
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
import { cn } from "@/lib/utils";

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
  const pathname = usePathname();
  const isHome = pathname === "/";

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
      tagColor: "bg-[#d8f3e5] text-[#14532d]",
    },
    {
      id: "lead",
      title: "Novo Lead",
      desc: "Cadastre alguém que te procurou para negociar.",
      icon: Share2,
      tag: "Comercial",
      tagColor: "bg-[#cff0f8] text-[#0c4a6e]",
    },
    {
      id: "contract",
      title: "Novo Contrato",
      desc: "Assinado por link, com validade e sem impressora.",
      icon: FileText,
      tag: "Jurídico",
      tagColor: "bg-[#ece8fd] text-[#1e1b4b]",
    },
    {
      id: "briefing",
      title: "Novo Briefing / Formulário",
      desc: "Perguntas que o cliente responde sem enrolar.",
      icon: ClipboardList,
      tag: "Coleta",
      tagColor: "bg-[#ffe9a8] text-[#78350f]",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 backdrop-blur-md transition-opacity",
          isHome ? "bg-black/80" : "bg-[#1e1f26]/60"
        )}
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div
        className={cn(
          "relative w-[calc(100vw-24px)] max-w-xl max-h-[90dvh] overflow-y-auto no-scrollbar rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in",
          isHome
            ? "bg-[#18191e] border border-white/[0.12] text-white"
            : "bg-white border border-[#eef0f6] text-[#18181b]"
        )}
      >
        {/* Header */}
        <div
          className={cn(
            "flex items-center justify-between pb-6 border-b",
            isHome ? "border-white/[0.08]" : "border-[#eef0f6]"
          )}
        >
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center",
                isHome
                  ? "bg-white/10 text-white"
                  : "bg-[#f1effe] text-[#6c63ff]"
              )}
            >
              <Sparkles className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div>
              <h3
                className={cn(
                  "text-xl font-bold tracking-tight",
                  isHome ? "text-white" : "text-[#18181b]"
                )}
              >
                O que você quer criar?
              </h3>
              <p
                className={cn(
                  "text-xs mt-0.5",
                  isHome ? "text-[#a1a1aa]" : "text-[#64748b]"
                )}
              >
                Escolha uma ação rápida para o seu estúdio.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={cn(
              "w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer",
              isHome
                ? "bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white"
                : "bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b]"
            )}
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
                className={cn(
                  "w-full text-left p-4 rounded-[22px] border transition-all duration-200 flex items-center justify-between group cursor-pointer",
                  isHome
                    ? "bg-[#131316] hover:bg-[#22232a] border-white/[0.06] hover:border-white/20"
                    : "bg-[#f8f9fc] hover:bg-[#f1effe]/60 border-[#eef0f6] hover:border-[#6c63ff]/30"
                )}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={cn(
                      "w-11 h-11 rounded-full border flex items-center justify-center group-hover:scale-105 transition-transform",
                      isHome
                        ? "bg-white/5 border-white/10 text-white"
                        : "bg-white border-[#eef0f6] text-[#6c63ff] shadow-2xs"
                    )}
                  >
                    <Icon className="w-5 h-5" strokeWidth={1.8} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "font-semibold text-[14.5px]",
                          isHome ? "text-white" : "text-[#18181b]"
                        )}
                      >
                        {act.title}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${act.tagColor}`}
                      >
                        {act.tag}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "text-xs mt-0.5 leading-relaxed",
                        isHome ? "text-[#a1a1aa]" : "text-[#64748b]"
                      )}
                    >
                      {act.desc}
                    </p>
                  </div>
                </div>

                <div
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0",
                    isHome
                      ? "bg-white/5 text-[#71717a] group-hover:text-white group-hover:bg-white/10"
                      : "bg-white border border-[#eef0f6] text-[#64748b] group-hover:text-white group-hover:bg-[#6c63ff] group-hover:border-[#6c63ff]"
                  )}
                >
                  <ArrowRight className="w-4 h-4" strokeWidth={1.8} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className={cn(
            "pt-4 border-t flex items-center justify-between text-xs",
            isHome
              ? "border-white/[0.08] text-[#71717a]"
              : "border-[#eef0f6] text-[#64748b]"
          )}
        >
          <span>Dica: você também pode arrastar arquivos direto pra tela.</span>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </div>
    </div>
  );
};
