"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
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
  Upload,
  Check,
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
  seedExampleWorkspaceIfEmpty,
} from "@/lib/onboarding/presets";

const FOCUS_ICONS: Record<FocusArea, React.ReactNode> = {
  design: <Palette className="w-4 h-4" />,
  dev: <Code2 className="w-4 h-4" />,
  marketing: <Megaphone className="w-4 h-4" />,
  consultoria: <Briefcase className="w-4 h-4" />,
  outro: <Sparkles className="w-4 h-4" />,
};

const BRAND_COLOR_PRESETS = [
  "#6c63ff",
  "#18181b",
  "#0284c7",
  "#16a34a",
  "#ff6b3d",
  "#db2777",
];

export default function OnboardingPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [focusArea, setFocusArea] = useState<FocusArea>("design");
  const [workMode, setWorkMode] = useState<WorkMode>("solo");
  const [priority, setPriority] = useState<PriorityGoal>("clients");

  const [brandName, setBrandName] = useState("");
  const [brandColor, setBrandColor] = useState("#6c63ff");
  const [brandLogo, setBrandLogo] = useState<string | null>(null);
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
          return;
        }
        const metaName = (user.user_metadata?.full_name as string) || "";
        if (metaName && !brandName) {
          setBrandName(`${metaName.split(" ")[0]} Studio`);
        }
      } catch {}
    })();
  }, [router]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBrandLogo(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFinish = async (skipBrand = false) => {
    setSaving(true);
    const finalColor = skipBrand ? "#6c63ff" : brandColor;
    const finalLogo = skipBrand ? null : brandLogo;
    const finalBrandName = brandName.trim() || "Meu Estúdio";

    const config: OnboardingConfig = {
      focusArea,
      workMode,
      priority,
      brandName: finalBrandName,
      brandColor: finalColor,
      brandLogo: finalLogo,
      completedAt: new Date().toISOString(),
      dismissedChecklist: false,
      steps: {
        realClient: false,
        firstProposal: false,
        previewClient: false,
      },
    };

    try {
      saveOnboardingConfig(config);
      seedExampleWorkspaceIfEmpty(config);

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
          studio_name: finalBrandName,
          onboarding_done: true,
          updated_at: new Date().toISOString(),
        });
      }

      const destination = getOnboardingDestination(priority);
      router.push(destination);
      router.refresh();
    } catch {
      router.push(getOnboardingDestination(priority));
    } finally {
      setSaving(false);
    }
  };

  const selectedFocus =
    FOCUS_AREA_OPTIONS.find((item) => item.id === focusArea) || FOCUS_AREA_OPTIONS[0];

  return (
    <div className="min-h-dvh w-full bg-[#f8f9fc] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl bg-white border border-[#eef0f6] rounded-[32px] p-6 sm:p-10 shadow-xl space-y-7 animate-scale-in">
        {/* Header & Progress Dots */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#1e1f26] text-white flex items-center justify-center">
              <InfinityIcon className="w-4 h-4" strokeWidth={2.2} />
            </div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#94a3b8]">
              Passo {step} de 4
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={`h-2 rounded-full transition-all ${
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

        {/* Tela 1: Foco Principal */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Qual é o seu foco principal?
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Vamos preparar um modelo de projeto e proposta pronto para o seu nicho.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {FOCUS_AREA_OPTIONS.map((option) => {
                const selected = focusArea === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setFocusArea(option.id);
                      setStep(2);
                    }}
                    className={`w-full text-left p-3.5 rounded-[20px] border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                      selected
                        ? "border-[#6c63ff] bg-[#f1effe]/60"
                        : "border-[#eef0f6] bg-[#f8f9fc] hover:bg-white hover:border-[#d8dce8]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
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
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tela 2: Como trabalha hoje */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Como você trabalha hoje?
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Ajustamos a interface para mostrar só o que faz sentido na sua rotina.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setWorkMode("solo");
                  setStep(3);
                }}
                className={`text-left p-5 rounded-[24px] border transition-all space-y-3 cursor-pointer ${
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
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkMode("team");
                  setStep(3);
                }}
                className={`text-left p-5 rounded-[24px] border transition-all space-y-3 cursor-pointer ${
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
              </button>
            </div>

            <div className="flex justify-start pt-1">
              <Button
                variant="ghost"
                onClick={() => setStep(1)}
                icon={<ArrowLeft className="w-4 h-4" />}
              >
                Voltar
              </Button>
            </div>
          </div>
        )}

        {/* Tela 3: Prioridade hoje */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Qual sua prioridade hoje?
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Vamos abrir direto a área que resolve isso primeiro para você.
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
              ].map((item) => {
                const selected = priority === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPriority(item.id);
                      setStep(4);
                    }}
                    className={`w-full text-left p-4 rounded-[20px] border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                      selected
                        ? "border-[#6c63ff] bg-[#f1effe]/60"
                        : "border-[#eef0f6] bg-[#f8f9fc] hover:bg-white hover:border-[#d8dce8]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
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
                  </button>
                );
              })}
            </div>

            <div className="flex justify-start pt-1">
              <Button
                variant="ghost"
                onClick={() => setStep(2)}
                icon={<ArrowLeft className="w-4 h-4" />}
              >
                Voltar
              </Button>
            </div>
          </div>
        )}

        {/* Tela 4: Setup Visual da Marca (Opcional) + Mini-Preview */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Deixe com a cara da sua marca
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Opcional. Seus clientes verão essa identidade nas propostas e no portal.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Nome do Estúdio / Marca
                  </label>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="ex: Aurora Studio"
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-sm text-[#18181b] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Logo (opcional)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full bg-[#f8f9fc] hover:bg-white border border-dashed border-[#cbd5e1] rounded-2xl px-4 py-2.5 text-xs font-semibold text-[#475569] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#6c63ff]" />
                    <span>{brandLogo ? "Trocar imagem" : "Enviar logo"}</span>
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Cor principal
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {BRAND_COLOR_PRESETS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setBrandColor(color)}
                        className="w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110 cursor-pointer"
                        style={{
                          backgroundColor: color,
                          borderColor: brandColor === color ? "#18181b" : "transparent",
                        }}
                      >
                        {brandColor === color && (
                          <Check className="w-3.5 h-3.5 text-white" />
                        )}
                      </button>
                    ))}
                    <input
                      type="color"
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      title="Escolher cor personalizada"
                      className="w-7 h-7 rounded-full overflow-hidden border border-[#eef0f6] cursor-pointer p-0 bg-transparent"
                    />
                  </div>
                </div>
              </div>

              {/* Mini-preview em tempo real */}
              <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-[24px] p-4 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#94a3b8]">
                    Preview da Proposta
                  </span>
                  <span
                    className="text-[10px] font-bold px-2.5 py-0.5 rounded-full text-white"
                    style={{ backgroundColor: brandColor }}
                  >
                    {selectedFocus.label.split("/")[0].trim()}
                  </span>
                </div>

                <div className="bg-white border border-[#eef0f6] rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
                  <div className="flex items-center gap-2.5">
                    {brandLogo ? (
                      <img
                        src={brandLogo}
                        alt="Logo"
                        className="w-8 h-8 rounded-xl object-cover border border-[#eef0f6]"
                      />
                    ) : (
                      <div
                        className="w-8 h-8 rounded-xl text-white text-xs font-extrabold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: brandColor }}
                      >
                        {(brandName.trim() || "M").charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#18181b] truncate">
                        {brandName.trim() || "Meu Estúdio"}
                      </p>
                      <p className="text-[10px] text-[#64748b] truncate">
                        {selectedFocus.sampleProjectTitle.replace(" (Exemplo)", "")}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="w-full py-2 rounded-full text-[11px] font-bold text-white"
                    style={{ backgroundColor: brandColor }}
                  >
                    Aprovar proposta
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#eef0f6]">
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setStep(3)}
                  icon={<ArrowLeft className="w-4 h-4" />}
                >
                  Voltar
                </Button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleFinish(true)}
                  className="text-xs font-semibold text-[#64748b] hover:text-[#18181b] px-3 py-2 rounded-full hover:bg-[#f4f5f9] transition-colors cursor-pointer"
                >
                  Pular por enquanto
                </button>
              </div>

              <Button
                variant="primary"
                onClick={() => handleFinish(false)}
                disabled={saving}
                icon={<ArrowRight className="w-4 h-4 text-white" />}
              >
                {saving ? "Preparando..." : "Concluir e entrar"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
