"use client";

import React from "react";
import { Sparkles, Book, MessageCircle } from "lucide-react";
import { DarkCard } from "@/components/ui/dark-card";
import { Button } from "@/components/ui/button";

export default function AjudaPage() {
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div>
        <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
          SUPORTE & DICAS
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
          Central de Ajuda
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
          Aprenda a operar o SumiOS com máxima eficiência e velocidade.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <DarkCard className="p-7 flex flex-col justify-between min-h-[200px]">
          <div>
            <div className="w-10 h-10 rounded-full bg-[#d8f3e5] text-[#14532d] flex items-center justify-center mb-3">
              <Book className="w-5 h-5" />
            </div>
            <h3 className="text-base font-extrabold text-[#18181b]">Manual do Operador Solo</h3>
            <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
              Como cobrar, gerenciar etapas e apresentar resultados profissionais.
            </p>
          </div>
          <div className="pt-3">
            <Button variant="ghost" size="sm">Ler guia →</Button>
          </div>
        </DarkCard>

        <DarkCard className="p-7 flex flex-col justify-between min-h-[200px]">
          <div>
            <div className="w-10 h-10 rounded-full bg-[#ece8fd] text-[#4c1d95] flex items-center justify-center mb-3">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="text-base font-extrabold text-[#18181b]">Design System SumiOS</h3>
            <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
              Diretrizes de interface, cartões pastéis e regras de pílula-primeiro.
            </p>
          </div>
          <div className="pt-3">
            <Button variant="ghost" size="sm">Ver tokens →</Button>
          </div>
        </DarkCard>

        <DarkCard className="p-7 flex flex-col justify-between min-h-[200px]">
          <div>
            <div className="w-10 h-10 rounded-full bg-[#cff0f8] text-[#0c4a6e] flex items-center justify-center mb-3">
              <MessageCircle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-extrabold text-[#18181b]">Comunidade & Feedback</h3>
            <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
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
