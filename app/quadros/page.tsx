"use client";

import React from "react";
import { Plus, GitFork } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";

export default function QuadrosPage() {
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            REFERÊNCIAS & MOODBOARD
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Quadros
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
            A tela sem fim pra pensar antes de decidir. Moodboards, referências e wireframes rápidos.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
          >
            Novo quadro
          </Button>
        </div>
      </div>

      <DarkCard variant="container" className="p-12 text-center max-w-2xl mx-auto flex flex-col items-center justify-center">
        <div className="w-16 h-16 rounded-full bg-[#cff0f8] text-[#0284c7] flex items-center justify-center mb-4">
          <GitFork className="w-8 h-8" strokeWidth={1.8} />
        </div>
        <h2 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
          Crie seu primeiro quadro de referências
        </h2>
        <p className="text-xs sm:text-sm text-[#64748b] mt-2 max-w-md leading-relaxed">
          Cole screenshots, anote ideias, monte fluxos e apresente o conceito visual para seu cliente antes de codar ou abrir o Figma.
        </p>

        <div className="mt-6">
          <Button variant="primary">Criar quadro em branco</Button>
        </div>
      </DarkCard>
    </div>
  );
}
