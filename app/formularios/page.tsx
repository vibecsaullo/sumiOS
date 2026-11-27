"use client";

import React, { useState } from "react";
import { Plus, Copy, Eye, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { PastelCard } from "@/components/ui/pastel-card";

export default function FormulariosPage() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const forms = [
    {
      id: "f1",
      title: "Briefing de Identidade Visual",
      responses: 4,
      status: "Ativo",
      updatedAt: "Há 2 dias",
    },
    {
      id: "f2",
      title: "Briefing de Desenvolvimento Web / App",
      responses: 2,
      status: "Ativo",
      updatedAt: "Há 1 semana",
    },
  ];

  const handleCopyLink = (id: string) => {
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            BRIEFINGS & COLETA
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Formulários
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
            Briefings objetivos que o cliente responde sem reclamar.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
          >
            Novo formulário
          </Button>
        </div>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <PastelCard
          variant="mint"
          label="Respostas Coletadas"
          value="6"
          footerText="100% preenchidos"
        />

        <PastelCard
          variant="lavender"
          label="Formulários Ativos"
          value="2"
          footerText="Links compartilháveis"
        />

        <PastelCard
          variant="amber"
          label="Tempo Médio"
          value="4 min"
          footerText="Experiência sem atrito"
        />
      </section>

      {/* Forms List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {forms.map((form) => (
          <DarkCard key={form.id} className="p-6 flex flex-col justify-between min-h-[160px]">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#d8f3e5] text-[#14532d]">
                  {form.status}
                </span>
                <span className="text-xs text-[#94a3b8] font-medium">{form.updatedAt}</span>
              </div>
              <h3 className="text-lg font-extrabold text-[#18181b] mt-3">{form.title}</h3>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                {form.responses} respostas recebidas
              </p>
            </div>

            <div className="pt-4 mt-4 border-t border-[#eef0f6] flex items-center justify-between">
              <Button
                variant="secondary"
                size="sm"
                icon={
                  copiedId === form.id ? (
                    <Check className="w-3.5 h-3.5 text-[#16a34a]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )
                }
                onClick={() => handleCopyLink(form.id)}
              >
                {copiedId === form.id ? "Copiado!" : "Copiar link"}
              </Button>

              <Button variant="ghost" size="sm" icon={<Eye className="w-3.5 h-3.5" />}>
                Ver respostas
              </Button>
            </div>
          </DarkCard>
        ))}
      </div>
    </div>
  );
}
