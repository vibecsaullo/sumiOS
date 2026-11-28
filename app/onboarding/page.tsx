"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Infinity as InfinityIcon,
  ArrowRight,
  ArrowLeft,
  User,
  Target,
  MessageCircle,
  Mail,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState("");
  const [studioName, setStudioName] = useState("");
  const [monthlyGoal, setMonthlyGoal] = useState("");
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
        if (metaName) setFullName(metaName);
      } catch {}
    })();
  }, [router]);

  const handleFinish = async (goToPath = "/") => {
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const numericGoal = Number(monthlyGoal.replace(/\D/g, "")) || 0;

      if (user) {
        await supabase.from("profiles").upsert({
          id: user.id,
          email: user.email || "",
          full_name: fullName.trim() || "Operador",
          studio_name: studioName.trim() || "Meu Estúdio",
          monthly_goal: numericGoal,
          onboarding_done: true,
          updated_at: new Date().toISOString(),
        });
      }

      if (numericGoal > 0) {
        localStorage.setItem("@sumios:finance-goal-v2", String(numericGoal));
      }

      router.push(goToPath);
      router.refresh();
    } catch {
      router.push(goToPath);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#f8f9fc] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white border border-[#eef0f6] rounded-[32px] p-7 sm:p-10 shadow-xl space-y-7 animate-scale-in">
        {/* Progress Dots */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-[#1e1f26] text-white flex items-center justify-center">
              <InfinityIcon className="w-4 h-4" strokeWidth={2.2} />
            </div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#94a3b8]">
              Passo {step} de 3
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`h-2 rounded-full transition-all ${
                  step === n ? "w-7 bg-[#6c63ff]" : step > n ? "w-2 bg-[#16a34a]" : "w-2 bg-[#e2e8f0]"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Nome & Estúdio */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Boas-vindas ao SumiOS
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Vamos personalizar seu espaço. Tudo começa limpo para você construir do zero.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Seu Nome *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="ex: Mariana Silva"
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Nome do seu Estúdio / Operação
                </label>
                <input
                  type="text"
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  placeholder="ex: Mariana Design Studio"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-3 text-sm text-[#18181b] outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                variant="primary"
                onClick={() => {
                  if (fullName.trim()) setStep(2);
                }}
                disabled={!fullName.trim()}
                icon={<ArrowRight className="w-4 h-4 text-white" />}
              >
                Continuar
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Meta Mensal */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Defina sua meta mensal
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Opcional. Ajuda a acompanhar seu progresso no painel e no Financeiro.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Meta de Faturamento (R$)
              </label>
              <div className="relative">
                <Target className="w-4 h-4 text-[#6c63ff] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    monthlyGoal
                      ? `R$ ${Number(monthlyGoal.replace(/\D/g, "")).toLocaleString("pt-BR")}`
                      : ""
                  }
                  onChange={(e) => setMonthlyGoal(e.target.value.replace(/\D/g, ""))}
                  placeholder="R$ 10.000"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm font-bold text-[#18181b] outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                variant="ghost"
                onClick={() => setStep(1)}
                icon={<ArrowLeft className="w-4 h-4" />}
              >
                Voltar
              </Button>
              <Button
                variant="primary"
                onClick={() => setStep(3)}
                icon={<ArrowRight className="w-4 h-4 text-white" />}
              >
                Continuar
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Conectar Canais */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
                Conecte seus canais
              </h1>
              <p className="text-xs text-[#64748b] mt-1 font-medium">
                Você pode conectar seu WhatsApp e E-mail agora ou depois a qualquer momento.
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleFinish("/whatsapp")}
                className="w-full p-4 rounded-2xl bg-[#f8f9fc] hover:bg-[#d8f3e5]/50 border border-[#eef0f6] hover:border-[#16a34a]/40 flex items-center justify-between transition-all cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#d8f3e5] text-[#14532d] flex items-center justify-center">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#18181b]">Conectar WhatsApp</p>
                    <p className="text-xs text-[#64748b]">Escaneie o QR Code da sua conta</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#64748b]" />
              </button>

              <button
                type="button"
                onClick={() => handleFinish("/email")}
                className="w-full p-4 rounded-2xl bg-[#f8f9fc] hover:bg-[#f1effe]/70 border border-[#eef0f6] hover:border-[#6c63ff]/40 flex items-center justify-between transition-all cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#ece8fd] text-[#4c1d95] flex items-center justify-center">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#18181b]">Conectar E-mail</p>
                    <p className="text-xs text-[#64748b]">Vincule seu Gmail ou Outlook</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#64748b]" />
              </button>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                variant="ghost"
                onClick={() => setStep(2)}
                icon={<ArrowLeft className="w-4 h-4" />}
              >
                Voltar
              </Button>
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => handleFinish("/")}
                icon={<Check className="w-4 h-4 text-white" />}
              >
                {saving ? "Finalizando..." : "Ir para o SumiOS"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
