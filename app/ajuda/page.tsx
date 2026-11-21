"use client";

import React from "react";
import { HelpCircle, Sparkles, Book, MessageCircle } from "lucide-react";
import { DarkCard } from "@/components/ui/dark-card";
import { Button } from "@/components/ui/button";

export default function AjudaPage() {
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div>
        <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#71717a]">
          SUPORTE & DICAS
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-0.5">
          Central de Ajuda
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#a1a1aa] mt-1">
          Aprenda a operar o SumiOS com máxima eficiência e velocidade.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <DarkCard className="p-7 flex flex-col justify-between min-h-[200px]">
          <div>
            <div className="w-10 h-10 rounded-full bg-pastel-mint text-pastel-mint-text flex items-center justify-center mb-3">
              <Book className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">Manual do Operador Solo</h3>
            <p className="text-xs text-[#a1a1aa] mt-1">
              Como cobrar, gerenciar etapas e apresentar resultados profissionais.
            </p>
          </div>
          <div className="pt-3">
            <Button variant="ghost" size="sm">Ler guia →</Button>
          </div>
        </DarkCard>

        <DarkCard className="p-7 flex flex-col justify-between min-h-[200px]">
          <div>
            <div className="w-10 h-10 rounded-full bg-pastel-lavender text-pastel-lavender-text flex items-center justify-center mb-3">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">Design System Tifólio</h3>
            <p className="text-xs text-[#a1a1aa] mt-1">
              Diretrizes de interface, cartões pastéis e regras de pílula-primeiro.
            </p>
          </div>
          <div className="pt-3">
            <Button variant="ghost" size="sm">Ver tokens →</Button>
          </div>
        </DarkCard>

        <DarkCard className="p-7 flex flex-col justify-between min-h-[200px]">
          <div>
            <div className="w-10 h-10 rounded-full bg-pastel-ice text-pastel-ice-text flex items-center justify-center mb-3">
              <MessageCircle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">Comunidade & Feedback</h3>
            <p className="text-xs text-[#a1a1aa] mt-1">
              Compartilhe sugestões e troque experiências com outros fundadores solo.
            </p>
          </div>
          <div className="pt-3">
            <Button variant="ghost" size="sm">Entrar na comunidade →</Button>
          </div>
        </DarkCard>
      </div>
    </div>
  );
}
