"use client";

import React, { useState, useEffect } from "react";
import { User, Bell, Palette, Database, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { Input } from "@/components/ui/input";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { canManageTeam } from "@/lib/auth/rbac";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  MigrationAndBackupPanel,
  OrgManagementPanel,
} from "@/components/configuracoes/org-and-migration-panel";
import { WorkspaceBackupPanel } from "@/components/configuracoes/workspace-backup-panel";

export default function ConfiguracoesPage() {
  const { profile, activeRole, allowedModules, refreshProfile } = useAuthProfile();
  const [activeTab, setActiveTab] = useState<"studio" | "team" | "backup">("studio");
  const canSeeTeamTab = !activeRole || canManageTeam(activeRole, allowedModules);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if ((tab === "equipe" || tab === "team") && canSeeTeamTab) {
      setActiveTab("team");
    } else if (tab === "backup") {
      setActiveTab("backup");
    }
  }, [canSeeTeamTab]);
  const [fullName, setFullName] = useState("");
  const [studioName, setStudioName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || "");
      setStudioName(profile.studio_name || "");
      setEmail(profile.email || "");
    }
  }, [profile]);

  const handleSave = async () => {
    if (!profile?.id) return;
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          studio_name: studioName.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id);
      await refreshProfile();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    } catch {}
    setSaving(false);
  };
  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div>
        <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
          PREFERÊNCIAS & SISTEMA
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
          Configurações
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
          Personalize a identidade do seu estúdio, notificações e integrações.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Navigation Tabs */}
        <div className="lg:col-span-3 bg-white border border-[#eef0f6] rounded-full lg:rounded-[24px] p-1.5 lg:p-2 flex lg:flex-col overflow-x-auto lg:overflow-x-visible no-scrollbar gap-1.5 lg:gap-0 lg:space-y-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className={`whitespace-nowrap shrink-0 lg:w-full text-left px-4 py-2 lg:py-2.5 rounded-full font-semibold text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${
              activeTab === "studio"
                ? "bg-[#6c63ff] text-white shadow-sm"
                : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span>Perfil & Estúdio</span>
          </button>
          {canSeeTeamTab && (
            <button
              type="button"
              onClick={() => setActiveTab("team")}
              className={`whitespace-nowrap shrink-0 lg:w-full text-left px-4 py-2 lg:py-2.5 rounded-full font-semibold text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${
                activeTab === "team"
                  ? "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Equipe e Permissões</span>
            </button>
          )}
          <button
            type="button"
            className="w-full text-left px-4 py-2.5 rounded-full text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9] font-semibold text-xs flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Palette className="w-4 h-4" />
            <span>Design Tokens & Tema</span>
          </button>
          <button
            type="button"
            className="w-full text-left px-4 py-2.5 rounded-full text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9] font-semibold text-xs flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            <span>Notificações</span>
          </button>
          {canSeeTeamTab && (
            <button
              type="button"
              onClick={() => setActiveTab("backup")}
              className={`whitespace-nowrap shrink-0 lg:w-full text-left px-4 py-2 lg:py-2.5 rounded-full font-semibold text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${
                activeTab === "backup"
                  ? "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              }`}
            >
              <Database className="w-4 h-4 shrink-0" />
              <span>Dados e Backup</span>
            </button>
          )}
        </div>

        {/* Content Panel */}
        <div className="lg:col-span-9">
          {activeTab === "team" ? (
            <OrgManagementPanel />
          ) : activeTab === "backup" ? (
            <div className="space-y-6">
              <WorkspaceBackupPanel />
              <MigrationAndBackupPanel />
            </div>
          ) : (
            <DarkCard variant="container" className="space-y-6">
            <h3 className="text-lg font-extrabold text-[#18181b]">Dados do Estúdio</h3>

            <div className="space-y-4 max-w-lg">
              <div>
                <label className="text-xs font-bold text-[#64748b] block mb-1.5">
                  Nome do Operador
                </label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Seu nome"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#64748b] block mb-1.5">
                  Nome do Estúdio / Operação
                </label>
                <Input
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  placeholder="Nome do seu estúdio"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#64748b] block mb-1.5">
                  E-mail da Conta
                </label>
                <Input value={email} disabled />
              </div>

              <div className="pt-2 flex items-center gap-3">
                <Button variant="primary" onClick={handleSave} disabled={saving}>
                  {saving ? "Salvando..." : "Salvar alterações"}
                </Button>
                {savedToast && (
                  <span className="text-xs font-bold text-[#16a34a]">
                    Alterações salvas!
                  </span>
                )}
              </div>
            </div>
          </DarkCard>
          )}
        </div>
      </div>
    </div>
  );
}
