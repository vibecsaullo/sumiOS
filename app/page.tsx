"use client";

import React, { useState, useEffect } from "react";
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
  ArrowUpRight,
  Layers,
} from "lucide-react";
import { PastelCard } from "@/components/ui/pastel-card";
import { DarkCard } from "@/components/ui/dark-card";
import { PillDropdown } from "@/components/ui/dropdown";
import { Button } from "@/components/ui/button";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { GoalModal } from "@/components/financeiro/goal-modal";
import {
  syncStudioProjectsToInvoices,
  loadMonthlyGoal,
  saveMonthlyGoal,
  computeDashboardFinance,
  computeStudioHealth,
  formatShortBRL,
  DashboardFinanceMetrics,
  StudioHealthSummary,
} from "@/lib/finance/sync";

export default function HomePage() {
  const { profile } = useAuthProfile();
  const firstName = profile?.full_name?.trim().split(" ")[0] || "";
  const studioLabel = profile?.studio_name?.trim() || "Ambiente Principal";
  const [ambient, setAmbient] = useState("principal");
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [financeMetrics, setFinanceMetrics] = useState<DashboardFinanceMetrics>(() =>
    computeDashboardFinance([], null)
  );
  const [studioHealth, setStudioHealth] = useState<StudioHealthSummary>(() =>
    computeStudioHealth([], computeDashboardFinance([], null))
  );

  const refreshDashboardData = () => {
    const { invoices, projects } = syncStudioProjectsToInvoices();
    const goal = loadMonthlyGoal();
    const fin = computeDashboardFinance(invoices, goal);
    const health = computeStudioHealth(projects, fin);
    setFinanceMetrics(fin);
    setStudioHealth(health);
  };

  useEffect(() => {
    refreshDashboardData();
    const onSync = () => refreshDashboardData();
    window.addEventListener("storage", onSync);
    window.addEventListener("focus", onSync);
    return () => {
      window.removeEventListener("storage", onSync);
      window.removeEventListener("focus", onSync);
    };
  }, []);

  const handleSaveGoalFromHome = (goal: number | null) => {
    saveMonthlyGoal(goal);
    refreshDashboardData();
  };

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

  const today = new Date();
  const formattedHeaderDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(today)
    .replace("-feira", "")
    .toUpperCase();
  const currentMonthName = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
  }).format(today);

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Top Greeting Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2">
        <div>
          <span className="text-[12px] font-bold uppercase tracking-widest text-[#94a3b8]">
            {formattedHeaderDate}
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#18181b] tracking-tight mt-1">
            {firstName ? `Boas-vindas, ${firstName}` : "Boas-vindas ao SumiOS"}
          </h1>
          <p className="text-[15px] text-[#64748b] font-medium mt-1.5">
            Seu estúdio está pronto para o primeiro projeto.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <PillDropdown
            label="Ambiente"
            value={ambient}
            onChange={setAmbient}
            options={[
              { label: studioLabel, value: "principal" },
              { label: "Estúdio Pessoal", value: "freelance" },
            ]}
          />
        </div>
      </section>

      {/* Hero 2-Card Row: Frase do Dia + Saúde do Estúdio */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Frase do Dia Card */}
        <div className="lg:col-span-7 rounded-card p-5 sm:p-8 bg-[#ffdcd5] text-[#7f1d1d] border border-[#f8c4ba] flex flex-col justify-between min-h-[200px] sm:min-h-[220px] shadow-sm relative overflow-hidden group">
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
        <div className="lg:col-span-5 rounded-card p-5 sm:p-8 bg-white border border-[#eef0f6] text-[#18181b] flex flex-col justify-between min-h-[200px] sm:min-h-[220px] shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff]">
                Saúde do Estúdio
              </span>
              <div className="w-8 h-8 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center font-bold text-sm">
                {studioHealth.mood}
              </div>
            </div>

            <h3 className="text-xl font-extrabold tracking-tight mt-3 text-[#18181b]">
              {studioHealth.title}
            </h3>
            <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
              {studioHealth.subtitle}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-[#eef0f6]">
            <div className="flex items-center justify-between text-xs mb-1.5 font-bold">
              <span className="text-[#64748b]">
                {studioHealth.totalCount > 0 ? "Índice de Saúde" : "Progresso de Setup"}
              </span>
              <span className="text-[#6c63ff]">
                {studioHealth.totalCount > 0 ? studioHealth.score : progressPercent}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#f1effe] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#6c63ff] rounded-full transition-all duration-300"
                style={{
                  width: `${studioHealth.totalCount > 0 ? studioHealth.score : progressPercent}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 mt-3 pt-2 text-[11px] text-[#64748b]">
              <div>
                <span className="font-bold text-[#18181b] block">Projetos</span>
                <span>{studioHealth.projectsLabel}</span>
              </div>
              <div>
                <span className="font-bold text-[#18181b] block">Dinheiro</span>
                <span>{studioHealth.moneyLabel}</span>
              </div>
              <div>
                <span className="font-bold text-[#18181b] block">Etapas</span>
                <span>{studioHealth.stepsLabel}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* "Vamos montar o seu estúdio" Checklist Card */}
      <section>
        <DarkCard variant="card" className="p-5 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-[#eef0f6]">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#18181b] tracking-tight">
                Vamos montar o seu estúdio
              </h2>
              <p className="text-xs sm:text-[13px] text-[#64748b] mt-0.5">
                Cinco passos, na ordem de um cliente de verdade.
              </p>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#f1effe] text-[#6c63ff]">
                {completedSteps.length} de {checklistSteps.length} concluídos ({progressPercent}%)
              </span>
            </div>
          </div>

          {/* Progress track */}
          <div className="w-full h-1.5 bg-[#f1effe] rounded-full my-4 overflow-hidden">
            <div
              className="h-full bg-[#6c63ff] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Checklist Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            {checklistSteps.map((step) => {
              const isDone = completedSteps.includes(step.id);

              return (
                <div
                  key={step.id}
                  className={`p-4 rounded-[22px] border transition-all duration-200 flex items-center justify-between ${
                    isDone
                      ? "bg-[#f8f9fc] border-[#eef0f6] opacity-75"
                      : "bg-[#f8f9fc] border-[#eef0f6] hover:border-[#6c63ff]/40 hover:bg-[#f1effe]/40 shadow-2xs"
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
                          className="w-5 h-5 text-[#16a34a]"
                          strokeWidth={2}
                        />
                      ) : (
                        <Circle
                          className="w-5 h-5 text-[#94a3b8] hover:text-[#6c63ff]"
                          strokeWidth={1.8}
                        />
                      )}
                    </button>

                    <div className="min-w-0">
                      <Link
                        href={step.href}
                        className={`font-bold text-[13.5px] hover:underline block truncate ${
                          isDone ? "line-through text-[#94a3b8]" : "text-[#18181b]"
                        }`}
                      >
                        {step.title}
                      </Link>
                      <p className="text-xs text-[#64748b] truncate mt-0.5">
                        {step.desc}
                      </p>
                    </div>
                  </div>

                  <Link
                    href={step.href}
                    className="w-8 h-8 rounded-full bg-white border border-[#eef0f6] hover:bg-[#6c63ff] hover:border-[#6c63ff] flex items-center justify-center text-[#64748b] hover:text-white shrink-0 transition-colors shadow-2xs"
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
          badge={`de ${studioHealth.totalCount}`}
          value={String(studioHealth.activeCount)}
          footerText={
            studioHealth.activeCount > 0
              ? `${studioHealth.doneCount} concluído(s)`
              : "Nenhum projeto ativo"
          }
        />

        <PastelCard
          variant="white"
          label={`Meta de ${currentMonthName}`}
          badge="Editar"
          badgeAction={() => setIsGoalModalOpen(true)}
          value={`${financeMetrics.goalPercent}%`}
          progressPercent={financeMetrics.goalPercent}
          footerText={
            financeMetrics.monthlyGoal && financeMetrics.monthlyGoal > 0
              ? `${formatShortBRL(financeMetrics.receivedThisMonth)} de ${formatShortBRL(financeMetrics.monthlyGoal)}`
              : "Defina sua meta no Financeiro"
          }
          footerMeta={
            financeMetrics.monthlyGoal && financeMetrics.monthlyGoal > 0
              ? financeMetrics.goalPercent >= 100
                ? "Meta batida!"
                : "Sincronizado"
              : "Clique em Editar"
          }
          className="border border-[#eef0f6]"
        />

        <PastelCard
          variant="ice"
          label="A receber"
          value={formatShortBRL(financeMetrics.toReceiveTotal)}
          footerText={
            financeMetrics.toReceiveCount > 0
              ? `${financeMetrics.toReceiveCount} lançamento(s) em aberto`
              : "Nada em aberto"
          }
        />

        <PastelCard
          variant="white"
          label="Lucro do mês"
          value={formatShortBRL(financeMetrics.netProfitThisMonth)}
          footerText={
            financeMetrics.expensesThisMonth > 0
              ? `Entradas ${formatShortBRL(financeMetrics.receivedThisMonth)} · Desp. ${formatShortBRL(financeMetrics.expensesThisMonth)}`
              : financeMetrics.receivedCountThisMonth > 0
                ? `${financeMetrics.receivedCountThisMonth} recebimento(s) no mês`
                : "Nenhum recebimento no mês"
          }
          className="border border-[#eef0f6]"
        />
      </section>

      <GoalModal
        isOpen={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        currentGoal={financeMetrics.monthlyGoal}
        currentMonthName={currentMonthName}
        onSaveGoal={handleSaveGoalFromHome}
      />

      {/* "Suas ferramentas" Section */}
      <section className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#18181b] tracking-tight">
              Suas ferramentas
            </h2>
          </div>
          <span className="text-xs sm:text-[13px] text-[#64748b] font-semibold">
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
              <Link
                href="/quadros"
                className="bg-white text-[#00b8e6] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Criar
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Quadros
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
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
              <Link
                href="/formularios"
                className="bg-white text-[#10b981] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Atender
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Formulários
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                Briefing que o cliente responde sem reclamar.
              </p>
            </div>
          </div>

          {/* Contratos */}
          <div className="rounded-[24px] p-5 bg-[#6c63ff] text-white flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Edit3 className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Link
                href="/contratos"
                className="bg-white text-[#6c63ff] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Atender
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Contratos
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                Contrato assinado sem imprimir nada.
              </p>
            </div>
          </div>

          {/* MotionBox */}
          <div className="rounded-[24px] p-5 bg-[#ff6b3d] text-white flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Film className="w-5 h-5 text-white" strokeWidth={2} />
              </div>
              <Link
                href="/motionbox"
                className="bg-white text-[#ff6b3d] hover:bg-neutral-100 text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Criar
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                MotionBox
              </h3>
              <p className="text-xs text-white/85 mt-1 leading-snug">
                Animação pronta esperando as suas fotos. Sai em MP4.
              </p>
            </div>
          </div>

          {/* Grid */}
          <div className="rounded-[24px] p-5 bg-[#ffe9a8] text-[#78350f] flex flex-col justify-between min-h-[190px] shadow-sm hover:-translate-y-0.5 transition-transform duration-200">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-full bg-[#78350f]/10 flex items-center justify-center">
                <Layers className="w-5 h-5 text-[#78350f]" strokeWidth={2} />
              </div>
              <Link
                href="/estudio"
                className="bg-[#18181b] text-white hover:bg-black text-xs font-bold px-3.5 py-1.5 rounded-full shadow-2xs"
              >
                Criar
              </Link>
            </div>
            <div>
              <h3 className="text-base font-bold text-[#78350f] tracking-tight">
                Grid
              </h3>
              <p className="text-xs text-[#78350f]/80 mt-1 leading-snug">
                Seu logo em SVG vira vídeo animado.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
