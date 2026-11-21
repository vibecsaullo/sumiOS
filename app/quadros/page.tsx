"use client";

import React from "react";
import { Plus, GitFork, Sparkles, Image, Layout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";

export default function QuadrosPage() {
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#71717a]">
            REFERÊNCIAS & MOODBOARD
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-0.5">
            Quadros
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#a1a1aa] mt-1">
            A tela sem fim pra pensar antes de decidir. Moodboards, referências e wireframes rápidos.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
          >
            Novo quadro
          </Button>
        </div>
      </div>

      <DarkCard variant="container" className="p-12 text-center max-w-2xl mx-auto flex flex-col items-center justify-center">
        <div className="w-16 h-16 rounded-full bg-[#00b8e6]/20 border border-[#00b8e6]/30 text-[#00b8e6] flex items-center justify-center mb-4">
          <GitFork className="w-8 h-8" strokeWidth={1.8} />
        </div>
        <h2 className="text-2xl font-bold text-white tracking-tight">
          Crie seu primeiro quadro de referências
        </h2>
        <p className="text-xs sm:text-sm text-[#a1a1aa] mt-2 max-w-md">
          Cole screenshots, anote ideias, monte fluxos e apresente o conceito visual para seu cliente antes de codar ou abrir o Figma.
        </p>

        <div className="mt-6">
          <Button variant="primary">Criar quadro em branco</Button>
        </div>
      </DarkCard>
    </div>
  );
}
