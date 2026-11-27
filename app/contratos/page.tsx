"use client";

import React, { useState } from "react";
import {
  Plus,
  FileText,
  CheckCircle,
  FileUp,
  FileEdit,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ContratosPage() {
  const [activeFilter, setActiveFilter] = useState("todos");

  const filters = [
    { id: "todos", label: "Todos", count: 0, icon: FileText },
    {
      id: "esperando",
      label: "Esperando assinatura",
      count: 0,
      dotColor: "bg-[#f59e0b]",
    },
    { id: "rascunhos", label: "Rascunhos", count: 0, dotColor: "bg-[#6c63ff]" },
    { id: "assinados", label: "Assinados", count: 0, dotColor: "bg-[#16a34a]" },
  ];

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Layout Grid: Sidebar Filters + Main Hero Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2">
        {/* Left Filter Sidebar */}
        <div className="lg:col-span-3 space-y-5">
          <Button
            variant="primary"
            className="w-full justify-center"
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
          >
            Novo documento
          </Button>

          {/* Filter List */}
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-2 space-y-1 shadow-sm">
            {filters.map((f) => {
              const Icon = f.icon;
              const isActive = activeFilter === f.id;

              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id)}
                  className={`w-full flex items-center justify-between px-4 py-2.5 rounded-full text-[13.5px] font-semibold transition-all duration-200 select-none cursor-pointer ${
                    isActive
                      ? "bg-[#6c63ff] text-white shadow-sm"
                      : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {Icon ? (
                      <Icon className="w-4 h-4" strokeWidth={1.8} />
                    ) : (
                      <span className={`w-2 h-2 rounded-full ${f.dotColor}`} />
                    )}
                    <span>{f.label}</span>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      isActive ? "text-white/90" : "text-[#94a3b8]"
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Plano Free Box */}
          <div className="p-5 rounded-[24px] bg-white border border-[#eef0f6] space-y-3 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8]">
              PLANO FREE
            </span>
            <div>
              <div className="flex items-center justify-between text-xs text-[#18181b] font-bold mb-1.5">
                <span>0 de 2 envios usados</span>
              </div>
              <div className="w-full h-1.5 bg-[#f1effe] rounded-full overflow-hidden">
                <div className="h-full bg-[#6c63ff] w-0" />
              </div>
            </div>
            <button
              type="button"
              className="text-xs font-bold text-[#6c63ff] hover:underline flex items-center gap-1 pt-1 cursor-pointer"
            >
              <span>Assinar o PRO</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Main Panel */}
        <div className="lg:col-span-9 space-y-6">
          <div>
            <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
              CONTRATOS
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
              Contratos
            </h1>
            <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
              Nenhum documento ainda
            </p>
          </div>

          {/* Main Hero Card */}
          <div className="rounded-[28px] p-8 sm:p-14 bg-white border border-[#eef0f6] flex flex-col items-center justify-center text-center max-w-3xl mx-auto shadow-sm">
            {/* Mascot / Document Illustration */}
            <div className="relative mb-6">
              <div className="w-20 h-24 rounded-[16px] bg-[#ffe9a8] text-[#78350f] p-3 flex flex-col justify-between shadow-md">
                <div className="space-y-1.5">
                  <div className="w-8 h-1.5 rounded-full bg-[#78350f]/30" />
                  <div className="w-12 h-1.5 rounded-full bg-[#78350f]/30" />
                  <div className="w-10 h-1.5 rounded-full bg-[#78350f]/30" />
                </div>
                <div className="w-6 h-1 rounded-full bg-[#78350f]/40" />
              </div>
              <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-[#d8f3e5] border-2 border-white flex items-center justify-center text-[#14532d] shadow-sm">
                <CheckCircle className="w-5 h-5 text-[#16a34a]" />
              </div>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#18181b] tracking-tight">
              Seu primeiro contrato começa aqui
            </h2>

            <p className="text-xs sm:text-[14px] text-[#64748b] max-w-xl mt-3 leading-relaxed">
              Já tem o contrato pronto, do advogado ou do Word? Suba o PDF e marque
              onde cada pessoa assina. Não tem? Escreva aqui, a partir de um modelo
              com as cláusulas prontas. Cada pessoa assina pelo próprio link, e o
              documento fecha com data, hora e código de verificação.
            </p>

            {/* Quick Action Badges */}
            <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
              <button
                type="button"
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#ffe9a8] text-[#78350f] font-bold text-xs hover:brightness-95 transition-all shadow-2xs cursor-pointer"
              >
                <FileUp className="w-4 h-4" strokeWidth={2} />
                <span>O PDF que você já tem</span>
              </button>

              <button
                type="button"
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#ece8fd] text-[#4c1d95] font-bold text-xs hover:brightness-95 transition-all shadow-2xs cursor-pointer"
              >
                <FileEdit className="w-4 h-4" strokeWidth={2} />
                <span>Um modelo com as cláusulas prontas</span>
              </button>
            </div>

            {/* Main Primary Button */}
            <div className="mt-6">
              <Button
                variant="primary"
                size="md"
                icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
              >
                Novo documento
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
