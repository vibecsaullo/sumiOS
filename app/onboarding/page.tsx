"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Infinity as InfinityIcon,
  ArrowRight,
  ArrowLeft,
  Palette,
  Code2,
  Megaphone,
  Briefcase,
  Sparkles,
  User,
  Users,
  FolderKanban,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  FocusArea,
  WorkMode,
  PriorityGoal,
  OnboardingConfig,
  FOCUS_AREA_OPTIONS,
  getOnboardingDestination,
  saveOnboardingConfig,
} from "@/lib/onboarding/presets";

const FOCUS_ICONS: Record<FocusArea, React.ReactNode> = {
  design: <Palette className="w-4 h-4" />,
  dev: <Code2 className="w-4 h-4" />,
  marketing: <Megaphone className="w-4 h-4" />,
  consultoria: <Briefcase className="w-4 h-4" />,
  outro: <Sparkles className="w-4 h-4" />,
};

const stepVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? 24 : -24,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? -24 : 24,
  }),
};

export default function OnboardingPage() {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [direction, setDirection] = useState<number>(1);
  const [focusArea, setFocusArea] = useState<FocusArea>("design");
  const [workMode, setWorkMode] = useState<WorkMode>("solo");
  const [priority, setPriority] = useState<PriorityGoal>("clients");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.push("/login");
        }
      } catch {}
    })();
  }, [router]);

  const goToStep = (next: 1 | 2 | 3) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
  };

  const handleFinish = async (chosenPriority: PriorityGoal) => {
    setPriority(chosenPriority);
    setSaving(true);

    const config: OnboardingConfig = {
      focusArea,
      workMode,
      priority: chosenPriority,
      brandName: "Meu Estúdio",
      brandColor: "#6c63ff",
      brandLogo: null,
      completedAt: new Date().toISOString(),
      dismissedChecklist: true,
      steps: {
        realClient: false,
        firstProposal: false,
        previewClient: false,
      },
    };

    try {
      saveOnboardingConfig(config);

      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const metaName = (user.user_metadata?.full_name as string) || "";
        await supabase.from("profiles").upsert({
          id: user.id,
          email: user.email || "",
          full_name: metaName || "Operador",
          studio_name: metaName ? `${metaName.split(" ")[0]} Studio` : "Meu Estúdio",
          onboarding_done: true,
          updated_at: new Date().toISOString(),
        });
      }

      router.push(getOnboardingDestination(chosenPriority));
      router.refresh();
    } catch {
      router.push(getOnboardingDestination(chosenPriority));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#f8f9fc] flex items-center justify-center p-4 sm:p-6 overflow-x-hidden">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-xl bg-white border border-[#eef0f6] rounded-[32px] p-6 sm:p-10 shadow-xl space-y-7 overflow-hidden"
      >
        {/* Header & Progress Dots */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <motion.div
              whileHover={{ rotate: 10, scale: 1.05 }}
              transition={{ type: "spring", stiffness: 360, damping: 20 }}
              className="w-9 h-9 rounded-full bg-[#1e1f26] text-white flex items-center justify-center"
            >
              <InfinityIcon className="w-4 h-4" strokeWidth={2.2} />
            </motion.div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#94a3b8]">
              Passo {step} de 3
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <motion.span
                key={n}
                layout
                transition={{ type: "spring", stiffness: 340, damping: 26 }}
                className={`h-2 rounded-full ${
                  step === n
                    ? "w-7 bg-[#6c63ff]"
                    : step > n
                      ? "w-2 bg-[#16a34a]"
                      : "w-2 bg-[#e2e8f0]"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Animated Step Container */}
        <AnimatePresence mode="wait" custom={direction}>
          {step === 1 && (
            <motion.div
              key="step-1"
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                  Qual é o seu foco principal?
                </h1>
                <p className="text-xs text-[#64748b] mt-1 font-medium">
                  Vamos adaptar o ambiente e os modelos para a sua área de atuação.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {FOCUS_AREA_OPTIONS.map((option, idx) => {
                  const selected = focusArea === option.id;
                  return (
                    <motion.button
                      key={option.id}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.22,
                        delay: idx * 0.04,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      whileHover={{ y: -2, scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => {
                        setFocusArea(option.id);
                        goToStep(2);
                      }}
                      className={`w-full text-left p-3.5 rounded-[20px] border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        selected
                          ? "border-[#6c63ff] bg-[#f1effe]/60"
                          : "border-[#eef0f6] bg-[#f8f9fc] hover:bg-white hover:border-[#d8dce8]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            selected
                              ? "bg-[#6c63ff] text-white"
                              : "bg-white text-[#64748b] border border-[#eef0f6]"
                          }`}
                        >
                          {FOCUS_ICONS[option.id]}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#18181b]">{option.label}</p>
                          <p className="text-xs text-[#64748b] truncate">
                            {option.description}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#94a3b8] shrink-0" />
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-2"
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                  Como você trabalha hoje?
                </h1>
                <p className="text-xs text-[#64748b] mt-1 font-medium">
                  Ajustamos a interface para mostrar só o que faz sentido na sua rotina.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: 0.04 }}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setWorkMode("solo");
                    goToStep(3);
                  }}
                  className={`text-left p-5 rounded-[24px] border transition-colors space-y-3 cursor-pointer ${
                    workMode === "solo"
                      ? "border-[#6c63ff] bg-[#f1effe]/60"
                      : "border-[#eef0f6] bg-[#f8f9fc] hover:bg-white"
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-white border border-[#eef0f6] text-[#6c63ff] flex items-center justify-center">
                    <User className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-[#18181b]">
                      Sozinho / Freelancer
                    </p>
                    <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                      Tela mais enxuta, sem menus de gestão de equipe.
                    </p>
                  </div>
                </motion.button>

                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: 0.09 }}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setWorkMode("team");
                    goToStep(3);
                  }}
                  className={`text-left p-5 rounded-[24px] border transition-colors space-y-3 cursor-pointer ${
                    workMode === "team"
                      ? "border-[#6c63ff] bg-[#f1effe]/60"
                      : "border-[#eef0f6] bg-[#f8f9fc] hover:bg-white"
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-white border border-[#eef0f6] text-[#6c63ff] flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-[#18181b]">
                      Pequena equipe / Estúdio
                    </p>
                    <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                      Visão completa para acompanhar projetos e entregas.
                    </p>
                  </div>
                </motion.button>
              </div>

              <div className="flex justify-start pt-1">
                <Button
                  variant="ghost"
                  onClick={() => goToStep(1)}
                  icon={<ArrowLeft className="w-4 h-4" />}
                >
                  Voltar
                </Button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step-3"
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                  Qual sua prioridade hoje?
                </h1>
                <p className="text-xs text-[#64748b] mt-1 font-medium">
                  Escolha uma opção para abrir o estúdio direto no que importa agora.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {[
                  {
                    id: "clients" as PriorityGoal,
                    label: "Organizar clientes atuais",
                    desc: "Centralizar contatos, projetos em andamento e entregas",
                    icon: <FolderKanban className="w-4 h-4" />,
                  },
                  {
                    id: "proposals" as PriorityGoal,
                    label: "Fechar mais propostas",
                    desc: "Acompanhar leads e enviar propostas profissionais",
                    icon: <TrendingUp className="w-4 h-4" />,
                  },
                  {
                    id: "payments" as PriorityGoal,
                    label: "Controlar pagamentos",
                    desc: "Saber exatamente o que entrou e o que falta receber",
                    icon: <Wallet className="w-4 h-4" />,
                  },
                ].map((item, idx) => {
                  const selected = priority === item.id;
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      disabled={saving}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.22,
                        delay: idx * 0.05,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      whileHover={{ y: -2, scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => handleFinish(item.id)}
                      className={`w-full text-left p-4 rounded-[20px] border transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 ${
                        selected
                          ? "border-[#6c63ff] bg-[#f1effe]/60"
                          : "border-[#eef0f6] bg-[#f8f9fc] hover:bg-white hover:border-[#d8dce8]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            selected
                              ? "bg-[#6c63ff] text-white"
                              : "bg-white text-[#64748b] border border-[#eef0f6]"
                          }`}
                        >
                          {item.icon}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[#18181b]">{item.label}</p>
                          <p className="text-xs text-[#64748b]">{item.desc}</p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#94a3b8] shrink-0" />
                    </motion.button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-1">
                <Button
                  variant="ghost"
                  onClick={() => goToStep(2)}
                  disabled={saving}
                  icon={<ArrowLeft className="w-4 h-4" />}
                >
                  Voltar
                </Button>
                {saving && (
                  <span className="text-xs font-semibold text-[#6c63ff]">
                    Abrindo seu estúdio...
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
