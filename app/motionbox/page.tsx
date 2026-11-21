"use client";

import React from "react";
import { Plus, Film, Sparkles, Play, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";

export default function MotionBoxPage() {
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#71717a]">
            VÍDEOS & MOTION
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-0.5">
            MotionBox
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#a1a1aa] mt-1">
            Animações e motion design prontos esperando as suas fotos e logos.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="magic"
            icon={<Sparkles className="w-4 h-4 text-white" strokeWidth={2} />}
          >
            Gerar com IA
          </Button>

          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
          >
            Novo vídeo
          </Button>
        </div>
      </div>

      <DarkCard variant="container" className="p-12 text-center max-w-2xl mx-auto flex flex-col items-center justify-center">
        <div className="w-16 h-16 rounded-full bg-[#f97316]/20 border border-[#f97316]/30 text-[#f97316] flex items-center justify-center mb-4">
          <Film className="w-8 h-8" strokeWidth={1.8} />
        </div>
        <h2 className="text-2xl font-bold text-white tracking-tight">
          Crie vídeos de portfólio em segundos
        </h2>
        <p className="text-xs sm:text-sm text-[#a1a1aa] mt-2 max-w-md">
          Suba suas imagens estáticas do Figma ou Illustrator e exporte carrosséis em vídeo e animações MP4 com música e transições elegantes.
        </p>

        <div className="mt-6 flex items-center gap-3">
          <Button variant="primary">Explorar templates</Button>
        </div>
      </DarkCard>
    </div>
  );
}
