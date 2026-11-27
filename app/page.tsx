"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Quote,
  LayoutGrid,
  FileText,
  Edit3,
  Send,
  GitFork,
  CheckCircle2,
  Circle,
  Film,
  Sparkles,
  ArrowUpRight,
  Layers,
  ChevronRight,
  Plus,
} from "lucide-react";
import { PastelCard } from "@/components/ui/pastel-card";
import { DarkCard } from "@/components/ui/dark-card";
import { PillDropdown } from "@/components/ui/dropdown";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  const [ambient, setAmbient] = useState("principal");
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);

  const toggleStep = (stepIndex: number) => {
    setCompletedSteps((prev) =>
      prev.includes(stepIndex)
        ? prev.filter((i) => i !== stepIndex)
        : [...prev, stepIndex]
    );
  };

  const checklistSteps = [
    {
      id: 0,
      title: "Criar o primeiro projeto",
      desc: "O lugar onde prazo, etapas e dinheiro de um cliente moram.",
      icon: LayoutGrid,
      href: "/estudio",
    },
    {
      id: 1,
      title: "Montar um briefing",
      desc: "Pra receber o pedido pronto, sem caçar resposta no WhatsApp.",
      icon: FileText,
      href: "/formularios",
    },
    {
      id: 2,
      title: "Escrever um contrato",
      desc: "Com a sua marca, assinado por link, sem PDF nem impressora.",
      icon: Edit3,
      href: "/contratos",
    },
    {
      id: 3,
      title: "Enviar para um cliente",
      desc: "Briefing, contrato e entrada num endereço só.",
      icon: Send,
      href: "/clientes",
    },
    {
      id: 4,
      title: "Abrir um quadro",
      desc: "Pra juntar referência e pensar antes de desenhar.",
      icon: GitFork,
      href: "/quadros",
    },
  ];

  const progressPercent = Math.round(
    (completedSteps.length / checklistSteps.length) * 100
  );

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Top Greeting Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2">
        <div>
          <span className="text-[12px] font-bold uppercase tracking-widest text-[#71717a]">
            SEXTA, 16 DE OUTUBRO
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight mt-1">
            Boas-vindas, Saullo
          </h1>
          <p className="text-[15px] text-[#a1a1aa] mt-1.5">
            Seu estúdio está pronto para o primeiro projeto.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <PillDropdown
            label="Ambiente"
            value={ambient}
            onChange={setAmbient}
            options={[
              { label: "Ambiente Principal", value: "principal" },
              { label: "Studio Freelance", value: "freelance" },
              { label: "Agência VibeCoder", value: "agencia" },
            ]}
          />
        </div>
      </section>

      {/* Hero 2-Card Row: Frase do Dia + Saúde do Estúdio */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Frase do Dia Card */}
        <div className="lg:col-span-7 rounded-card p-5 sm:p-8 bg-[#ffdcd5] text-[#7f1d1d] flex flex-col justify-between min-h-[200px] sm:min-h-[220px] shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Quote className="w-4 h-4 opacity-80" strokeWidth={2.2} />
              <span className="text-[11.5px] font-bold uppercase tracking-wider opacity-90">
                Frase do Dia
              </span>
            </div>
          </div>

          <div className="my-auto py-3">
            <p className="text-xl sm:text-2xl font-bold leading-snug tracking-tight text-[#631818]">
              &ldquo;Você tem 3 monitores e trabalha numa janela de 800px. Todo
              mundo faz isso.&rdquo;
            </p>
          </div>

          <div className="text-xs font-semibold opacity-70">
            Pensamento do operador solo
          </div>
        </div>

        {/* Saúde do Estúdio Card */}
        <div className="lg:col-span-5 rounded-card p-5 sm:p-8 bg-[#ffffff] text-[#131316] flex flex-col justify-between min-h-[200px] sm:min-h-[220px] shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-black/5 text-[#131316]">
                Saúde do Estúdio
              </span>
              <div className="w-8 h-8 rounded-full bg-black/5 flex items-center justify-center font-bold text-sm">
                (•‿•)
              </div>
            </div>

            <h3 className="text-xl font-bold tracking-tight mt-3">
              Vamos começar?
            </h3>
            <p className="text-xs text-[#71717a] mt-1 leading-relaxed">
              Seu estúdio ainda está vazio. Crie o primeiro projeto, que eu
              cuido dos prazos.
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-black/[0.08]">
            <div className="flex items-center justify-between text-xs mb-1.5 font-semibold">
              <span className="text-[#71717a]">Progresso de Setup</span>
              <span>{progressPercent}%</span>
            </div>
            <div className="w-full h-1.5 bg-black/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#131316] rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 mt-3 pt-2 text-[11px] text-[#71717a]">
              <div>
                <span className="font-semibold text-[#131316] block">Projetos</span>
                <span>Nenhum ainda</span>
              </div>
              <div>
                <span className="font-semibold text-[#131316] block">Dinheiro</span>
                <span>Nada ainda</span>
              </div>
              <div>
                <span className="font-semibold text-[#131316] block">Etapas</span>
                <span>Nenhum ainda</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* "Vamos montar o seu estúdio" Checklist Card */}
      <section>
        <DarkCard variant="card" className="p-5 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-white/[0.08]">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Vamos montar o seu estúdio
              </h2>
              <p className="text-xs sm:text-[13px] text-[#a1a1aa] mt-0.5">
                Cinco passos, na ordem de um cliente de verdade.
              </p>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-white/10 text-white">
                {completedSteps.length} de {checklistSteps.length} concluídos ({progressPercent}%)
              </span>
            </div>
          </div>

          {/* Progress track */}
          <div className="w-full h-1 bg-white/[0.06] rounded-full my-4 overflow-hidden">
            <div
              className="h-full bg-pastel-mint-accent transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Checklist Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            {checklistSteps.map((step) => {
              const Icon = step.icon;
              const isDone = completedSteps.includes(step.id);

              return (
                <div
                  key={step.id}
                  className={`p-4 rounded-[22px] border transition-all duration-200 flex items-center justify-between ${
                    isDone
                      ? "bg-white/[0.04] border-white/15 opacity-75"
                      : "bg-[#131316] border-white/[0.06] hover:border-white/20 hover:bg-[#18191e]"
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0 pr-3">
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      className="cursor-pointer shrink-0 transition-transform active:scale-90"
                      title={isDone ? "Marcar como pendente" : "Marcar como feito"}
                    >
                      {isDone ? (
                        <CheckCircle2
                          className="w-5 h-5 text-pastel-mint-accent"
                          strokeWidth={2}
                        />
                      ) : (
                        <Circle
                          className="w-5 h-5 text-[#71717a] hover:text-white"
                          strokeWidth={1.8}
                        />
                      )}
                    </button>

                    <div className="min-w-0">
                      <Link
                        href={step.href}
                        className={`font-semibold text-[13.5px] hover:underline block truncate ${
                          isDone ? "line-through text-[#a1a1aa]" : "text-white"
                        }`}
                      >
                        {step.title}
                      </Link>
                      <p className="text-xs text-[#71717a] truncate mt-0.5">
                        {step.desc}
                      </p>
                    </div>
                  </div>

                  <Link
                    href={step.href}
                    className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#a1a1aa] hover:text-white shrink-0 transition-colors"
                  >
                    <ArrowUpRight className="w-4 h-4" strokeWidth={1.8} />
                  </Link>
                </div>
              );
            })}
          </div>
        </DarkCard>
      </section>

      {/* Signature Pastel Metric Cards Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <PastelCard
          variant="lavender"
          label="Em andamento"
          badge="de 0"
          value="0"
          footerText="Nenhum projeto ativo"
        />

        <PastelCard
          variant="white"
          label="Meta de outubro"
          badge="Editar"
          value="0%"
          progressPercent={0}
          footerText="R$ 0 de R$ 5 mil"
          footerMeta="Depois elas vêm."
        />

        <PastelCard
          variant="ice"
          label="A receber"
          value="R$ 0"
          footerText="Nada em aberto"
        />

        <PastelCard
          variant="white"
          label="Lucro do mês"
          value="R$ 0"
          footerText="Nenhum projeto fechado no mês"
        />
      </section>

      {/* "Suas ferramentas" Section */}
      <section className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Suas ferramentas
            </h2>
          </div>
          <span className="text-xs sm:text-[13px] text-[#71717a] font-medium">
            Para criar, atender e apresentar
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Quadros */}
          <div className="rounded-[24px] p-5 bg-[#00b8e6] text-white flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <GitFork className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Button
                size="sm"
                className="bg-white text-[#00b8e6] hover:bg-neutral-100 text-xs px-3.5 py-1"
              >
                Criar
              </Button>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Quadros
              </h3>
              <p className="text-xs text-white/80 mt-1 leading-snug">
                A tela sem fim pra pensar antes de decidir.
              </p>
            </div>
          </div>

          {/* Formulários */}
          <div className="rounded-[24px] p-5 bg-[#10b981] text-white flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <FileText className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Button
                size="sm"
                className="bg-white text-[#10b981] hover:bg-neutral-100 text-xs px-3.5 py-1"
              >
                Atender
              </Button>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Formulários
              </h3>
              <p className="text-xs text-white/80 mt-1 leading-snug">
                Briefing que o cliente responde sem reclamar.
              </p>
            </div>
          </div>

          {/* Contratos */}
          <div className="rounded-[24px] p-5 bg-[#a855f7] text-white flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Edit3 className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Button
                size="sm"
                className="bg-white text-[#a855f7] hover:bg-neutral-100 text-xs px-3.5 py-1"
              >
                Atender
              </Button>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Contratos
              </h3>
              <p className="text-xs text-white/80 mt-1 leading-snug">
                Contrato assinado sem imprimir nada.
              </p>
            </div>
          </div>

          {/* MotionBox */}
          <div className="rounded-[24px] p-5 bg-[#f97316] text-white flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Film className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Button
                size="sm"
                className="bg-white text-[#f97316] hover:bg-neutral-100 text-xs px-3.5 py-1"
              >
                Criar
              </Button>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                MotionBox
              </h3>
              <p className="text-xs text-white/80 mt-1 leading-snug">
                Animação pronta esperando as suas fotos. Sai em MP4.
              </p>
            </div>
          </div>

          {/* Grid */}
          <div className="rounded-[24px] p-5 bg-[#facc15] text-[#131316] flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-black/10 flex items-center justify-center">
                <Layers className="w-5 h-5 text-[#131316]" strokeWidth={2} />
              </div>
              <Button
                size="sm"
                className="bg-[#131316] text-white hover:bg-black text-xs px-3.5 py-1"
              >
                Criar
              </Button>
            </div>
            <div>
              <h3 className="text-base font-bold text-[#131316] tracking-tight">
                Grid
              </h3>
              <p className="text-xs text-[#131316]/80 mt-1 leading-snug">
                Seu logo em SVG vira vídeo animado.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
