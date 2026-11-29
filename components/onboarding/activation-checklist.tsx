"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Sparkles,
  UserPlus,
  FileText,
  Eye,
  X,
  ChevronUp,
  ChevronDown,
  Trash2,
  Check,
} from "lucide-react";
import {
  OnboardingConfig,
  EXAMPLE_CLIENT_ID,
  EXAMPLE_PROJECT_ID,
  FOCUS_AREA_OPTIONS,
  loadOnboardingConfig,
  saveOnboardingConfig,
  clearExampleSeedData,
} from "@/lib/onboarding/presets";
import type { ClientItem } from "@/components/clientes/types";
import type { StudioProject } from "@/components/estudio/types";

export const ActivationChecklist: React.FC = () => {
  const [config, setConfig] = useState<OnboardingConfig | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [showQuickClientModal, setShowQuickClientModal] = useState(false);
  const [showClientPreviewModal, setShowClientPreviewModal] = useState(false);
  const [hasExampleData, setHasExampleData] = useState(false);

  // Quick minimal client form (only Name + Email/WhatsApp)
  const [clientName, setClientName] = useState("");
  const [clientContactInfo, setClientContactInfo] = useState("");
  const [previewApproved, setPreviewApproved] = useState(false);

  const syncState = () => {
    const cfg = loadOnboardingConfig();
    if (!cfg) {
      setConfig(null);
      return;
    }

    // Auto-detect real clients or real projects created in the app
    let hasRealClient = cfg.steps?.realClient ?? false;
    let hasRealProject = cfg.steps?.firstProposal ?? false;
    let examplePresent = false;

    try {
      const rawClients = localStorage.getItem("@sumios:clients-v2");
      const clients: ClientItem[] = rawClients ? JSON.parse(rawClients) : [];
      if (clients.some((c) => c.id === EXAMPLE_CLIENT_ID)) examplePresent = true;
      if (clients.some((c) => c.id !== EXAMPLE_CLIENT_ID)) hasRealClient = true;
    } catch {}

    try {
      const rawProjects = localStorage.getItem("@sumios:studio-projects-v2");
      const projects: StudioProject[] = rawProjects ? JSON.parse(rawProjects) : [];
      if (projects.some((p) => p.id === EXAMPLE_PROJECT_ID)) examplePresent = true;
      if (projects.some((p) => p.id !== EXAMPLE_PROJECT_ID)) hasRealProject = true;
    } catch {}

    setHasExampleData(examplePresent);

    if (
      hasRealClient !== cfg.steps.realClient ||
      hasRealProject !== cfg.steps.firstProposal
    ) {
      const updated: OnboardingConfig = {
        ...cfg,
        steps: {
          ...cfg.steps,
          realClient: hasRealClient,
          firstProposal: hasRealProject,
        },
      };
      saveOnboardingConfig(updated);
      setConfig(updated);
    } else {
      setConfig(cfg);
    }
  };

  useEffect(() => {
    syncState();
    const onUpdate = () => syncState();
    window.addEventListener("sumios:onboarding-updated", onUpdate);
    window.addEventListener("storage", onUpdate);
    return () => {
      window.removeEventListener("sumios:onboarding-updated", onUpdate);
      window.removeEventListener("storage", onUpdate);
    };
  }, []);

  if (!config || config.dismissedChecklist) return null;

  const doneCount = [
    config.steps.realClient,
    config.steps.firstProposal,
    config.steps.previewClient,
  ].filter(Boolean).length;

  const handleDismiss = () => {
    const updated = { ...config, dismissedChecklist: true };
    saveOnboardingConfig(updated);
    setConfig(updated);
  };

  const handleCreateQuickClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    const now = new Date().toISOString();
    const isEmail = clientContactInfo.includes("@");
    const newClient: ClientItem = {
      id: `cli-${Date.now()}`,
      name: clientName.trim(),
      contact: clientName.trim(),
      email: isEmail ? clientContactInfo.trim() : "",
      phone: !isEmail ? clientContactInfo.trim() : "",
      segment: "Outro",
      status: "ativo",
      createdAt: now,
      updatedAt: now,
    };

    try {
      const raw = localStorage.getItem("@sumios:clients-v2");
      const list: ClientItem[] = raw ? JSON.parse(raw) : [];
      localStorage.setItem("@sumios:clients-v2", JSON.stringify([newClient, ...list]));
    } catch {}

    const updated: OnboardingConfig = {
      ...config,
      steps: { ...config.steps, realClient: true },
    };
    saveOnboardingConfig(updated);
    setConfig(updated);
    setClientName("");
    setClientContactInfo("");
    setShowQuickClientModal(false);
    window.dispatchEvent(new Event("storage"));
  };

  const handleOpenPreview = () => {
    setShowClientPreviewModal(true);
    if (!config.steps.previewClient) {
      const updated: OnboardingConfig = {
        ...config,
        steps: { ...config.steps, previewClient: true },
      };
      saveOnboardingConfig(updated);
      setConfig(updated);
    }
  };

  const handleClearExamples = () => {
    clearExampleSeedData();
    setHasExampleData(false);
    window.dispatchEvent(new Event("storage"));
  };

  const preset =
    FOCUS_AREA_OPTIONS.find((f) => f.id === config.focusArea) || FOCUS_AREA_OPTIONS[0];
  const brandColor = config.brandColor || "#6c63ff";
  const brandName = config.brandName || "Meu Estúdio";

  return (
    <>
      {/* Floating Discreet Checklist Widget */}
      <div className="fixed bottom-20 right-3 md:bottom-6 md:right-6 z-40 w-[300px] sm:w-[328px] select-none">
        {minimized ? (
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="ml-auto flex items-center gap-2.5 bg-[#1e1f26] text-white px-4 py-2.5 rounded-full shadow-2xl border border-white/10 hover:bg-[#2a2b36] transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#6c63ff]" />
            <span className="text-xs font-bold">Primeiros passos</span>
            <span className="text-[11px] font-extrabold bg-[#6c63ff] px-2 py-0.5 rounded-full">
              {doneCount}/3
            </span>
            <ChevronUp className="w-3.5 h-3.5 text-[#94a3b8]" />
          </button>
        ) : (
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-4 shadow-2xl space-y-3 animate-scale-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#18181b]">
                    Primeiros passos ({doneCount}/3)
                  </p>
                  <p className="text-[10px] text-[#64748b] font-medium">
                    Ative seu estúdio em menos de 2 min
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  title="Minimizar"
                  className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#64748b] flex items-center justify-center cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  title="Fechar checklist"
                  className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#64748b] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="w-full h-1.5 bg-[#f4f5f9] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#6c63ff] transition-all duration-300 rounded-full"
                style={{ width: `${(doneCount / 3) * 100}%` }}
              />
            </div>

            {/* 3 Activation Steps */}
            <div className="space-y-1.5">
              {/* Step 1 */}
              <button
                type="button"
                onClick={() => setShowQuickClientModal(true)}
                className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-[#f8f9fc] transition-colors text-left cursor-pointer"
              >
                {config.steps.realClient ? (
                  <CheckCircle2 className="w-4 h-4 text-[#16a34a] shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-xs font-semibold truncate ${
                      config.steps.realClient
                        ? "line-through text-[#94a3b8]"
                        : "text-[#18181b]"
                    }`}
                  >
                    1. Cadastrar primeiro cliente real
                  </p>
                </div>
                <UserPlus className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
              </button>

              {/* Step 2 */}
              <Link
                href="/estudio"
                onClick={() => {
                  const updated: OnboardingConfig = {
                    ...config,
                    steps: { ...config.steps, firstProposal: true },
                  };
                  saveOnboardingConfig(updated);
                  setConfig(updated);
                }}
                className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-[#f8f9fc] transition-colors text-left"
              >
                {config.steps.firstProposal ? (
                  <CheckCircle2 className="w-4 h-4 text-[#16a34a] shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-xs font-semibold truncate ${
                      config.steps.firstProposal
                        ? "line-through text-[#94a3b8]"
                        : "text-[#18181b]"
                    }`}
                  >
                    2. Criar proposta/projeto do nicho
                  </p>
                </div>
                <FileText className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
              </Link>

              {/* Step 3 */}
              <button
                type="button"
                onClick={handleOpenPreview}
                className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-[#f1effe]/60 transition-colors text-left cursor-pointer"
              >
                {config.steps.previewClient ? (
                  <CheckCircle2 className="w-4 h-4 text-[#16a34a] shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[#cbd5e1] shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-xs font-semibold truncate ${
                      config.steps.previewClient
                        ? "line-through text-[#94a3b8]"
                        : "text-[#18181b]"
                    }`}
                  >
                    3. Visualizar como cliente
                  </p>
                </div>
                <Eye className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" />
              </button>
            </div>

            {hasExampleData && (
              <div className="pt-2 border-t border-[#eef0f6] flex items-center justify-between">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ffe9a8] text-[#78350f]">
                  Exemplo ativo
                </span>
                <button
                  type="button"
                  onClick={handleClearExamples}
                  className="text-[11px] font-semibold text-[#64748b] hover:text-red-600 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Limpar exemplo
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Minimal Quick Client Modal (only Name + Email/WhatsApp) */}
      {showQuickClientModal && (
        <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#eef0f6] rounded-[28px] p-6 shadow-2xl space-y-5 animate-scale-in">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b]">
                  Novo cliente rápido
                </h3>
                <p className="text-xs text-[#64748b]">
                  Apenas o essencial para começar agora.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickClientModal(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f4f5f9] flex items-center justify-center text-[#64748b] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickClient} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Nome do Cliente *
                </label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="ex: Studio Brisa ou João Silva"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-sm text-[#18181b] outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  E-mail ou WhatsApp
                </label>
                <input
                  type="text"
                  value={clientContactInfo}
                  onChange={(e) => setClientContactInfo(e.target.value)}
                  placeholder="ex: contato@cliente.com ou (11) 99999-9999"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-sm text-[#18181b] outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQuickClientModal(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[#64748b] hover:bg-[#f4f5f9] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full text-xs font-bold bg-[#6c63ff] text-white hover:bg-[#5a52e0] cursor-pointer"
                >
                  Salvar cliente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Aha! Moment: Visualizar como Cliente (Portal / Proposta Preview) */}
      {showClientPreviewModal && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#f8f9fc] border border-[#eef0f6] rounded-[32px] overflow-hidden shadow-2xl animate-scale-in">
            {/* Top preview banner */}
            <div className="bg-[#1e1f26] text-white px-6 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#6c63ff]" />
                <span className="text-xs font-bold">
                  Modo Visualização do Cliente (Portal Público)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowClientPreviewModal(false)}
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              {/* Brand header */}
              <div className="flex items-center justify-between bg-white border border-[#eef0f6] rounded-[24px] p-5">
                <div className="flex items-center gap-3">
                  {config.brandLogo ? (
                    <img
                      src={config.brandLogo}
                      alt={brandName}
                      className="w-11 h-11 rounded-2xl object-cover border border-[#eef0f6]"
                    />
                  ) : (
                    <div
                      className="w-11 h-11 rounded-2xl text-white font-extrabold text-base flex items-center justify-center"
                      style={{ backgroundColor: brandColor }}
                    >
                      {brandName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-extrabold text-[#18181b]">{brandName}</p>
                    <p className="text-xs text-[#64748b]">
                      Proposta & Acompanhamento · {preset.sampleClientName}
                    </p>
                  </div>
                </div>
                <span
                  className="text-[11px] font-bold px-3 py-1 rounded-full text-white"
                  style={{ backgroundColor: brandColor }}
                >
                  Em andamento
                </span>
              </div>

              {/* Project preview card */}
              <div className="bg-white border border-[#eef0f6] rounded-[24px] p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8]">
                      Escopo do Projeto
                    </p>
                    <h4 className="text-lg font-extrabold text-[#18181b] mt-0.5">
                      {preset.sampleProjectTitle}
                    </h4>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8]">
                      Investimento
                    </p>
                    <p className="text-base font-extrabold text-[#18181b]">
                      R$ {preset.sampleAmount.toLocaleString("pt-BR")}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#eef0f6]">
                  {preset.deliverables.map((item, idx) => (
                    <div
                      key={item}
                      className="flex items-center gap-2.5 text-xs text-[#475569] font-medium"
                    >
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                        style={{
                          backgroundColor: idx === 0 ? "#16a34a" : brandColor,
                        }}
                      >
                        {idx === 0 ? <Check className="w-3 h-3" /> : idx + 1}
                      </span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#64748b]">
                    Seu cliente vê exatamente essa tela limpa e sem login.
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewApproved(true)}
                    className="px-5 py-2.5 rounded-full text-xs font-bold text-white transition-all cursor-pointer shrink-0"
                    style={{
                      backgroundColor: previewApproved ? "#16a34a" : brandColor,
                    }}
                  >
                    {previewApproved ? "Proposta aprovada!" : "Aprovar entrega"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
