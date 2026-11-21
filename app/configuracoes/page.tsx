"use client";

import React from "react";
import { User, Bell, Shield, Palette, Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { Input } from "@/components/ui/input";

export default function ConfiguracoesPage() {
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div>
        <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#71717a]">
          PREFERÊNCIAS & SISTEMA
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-0.5">
          Configurações
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#a1a1aa] mt-1">
          Personalize a identidade do seu estúdio, notificações e integrações.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Navigation Tabs */}
        <div className="lg:col-span-3 space-y-1">
          <button
            type="button"
            className="w-full text-left px-4 py-2.5 rounded-full bg-white/10 text-white font-semibold text-xs flex items-center gap-2.5"
          >
            <User className="w-4 h-4" />
            <span>Perfil & Estúdio</span>
          </button>
          <button
            type="button"
            className="w-full text-left px-4 py-2.5 rounded-full text-[#a1a1aa] hover:text-white hover:bg-white/[0.04] font-medium text-xs flex items-center gap-2.5 transition-colors"
          >
            <Palette className="w-4 h-4" />
            <span>Design Tokens & Tema</span>
          </button>
          <button
            type="button"
            className="w-full text-left px-4 py-2.5 rounded-full text-[#a1a1aa] hover:text-white hover:bg-white/[0.04] font-medium text-xs flex items-center gap-2.5 transition-colors"
          >
            <Bell className="w-4 h-4" />
            <span>Notificações</span>
          </button>
          <button
            type="button"
            className="w-full text-left px-4 py-2.5 rounded-full text-[#a1a1aa] hover:text-white hover:bg-white/[0.04] font-medium text-xs flex items-center gap-2.5 transition-colors"
          >
            <Database className="w-4 h-4" />
            <span>Backup & Exportação</span>
          </button>
        </div>

        {/* Content Panel */}
        <div className="lg:col-span-9">
          <DarkCard variant="container" className="space-y-6">
            <h3 className="text-lg font-bold text-white">Dados do Estúdio</h3>

            <div className="space-y-4 max-w-lg">
              <div>
                <label className="text-xs font-semibold text-[#a1a1aa] block mb-1.5">
                  Nome do Operador / Estúdio
                </label>
                <Input defaultValue="Saullo Sumiyoshi" />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#a1a1aa] block mb-1.5">
                  Tagline / Especialidade
                </label>
                <Input defaultValue="Fullstack Developer & UI/UX Designer Solo" />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#a1a1aa] block mb-1.5">
                  E-mail Profissional
                </label>
                <Input defaultValue="saullo@vibecoder.com" />
              </div>

              <div className="pt-2">
                <Button variant="primary">Salvar alterações</Button>
              </div>
            </div>
          </DarkCard>
        </div>
      </div>
    </div>
  );
}
