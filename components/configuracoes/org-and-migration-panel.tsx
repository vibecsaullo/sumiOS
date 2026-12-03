"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Users, Building2, CloudUpload, Database, RotateCcw, Plus, Trash2, CheckCircle2, Copy, Send, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { Input } from "@/components/ui/input";
import { migrateLocalIndexedDbToCloud } from "@/lib/document-storage";
import { InviteMemberModal } from "@/components/team/invite-member-modal";
import {
  ALL_ORG_ROLES,
  INVITABLE_ROLES,
  MODULE_METADATA,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  normalizeOrgRole,
  type InviteRole,
  type ModuleKey,
  type ModulePermissions,
} from "@/lib/auth/rbac";

interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface MemberItem {
  id: string;
  user_id: string;
  role: string;
  status?: string;
  allowed_modules?: ModulePermissions;
  profile?: { email?: string; full_name?: string; phone_canonical?: string };
}

interface InviteItem {
  id: string;
  email: string;
  role: string;
  token: string;
  status: string;
}

export const OrgManagementPanel: React.FC = () => {
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>("");
  const [activeRole, setActiveRole] = useState<string>("owner");
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [newOrgName, setNewOrgName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<InviteRole>("sales");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [schemaPending, setSchemaPending] = useState(false);

  const loadOrgsAndMembers = useCallback(async () => {
    try {
      const orgRes = await fetch("/api/organizations");
      if (orgRes.status === 503) {
        setSchemaPending(true);
        return;
      }
      if (!orgRes.ok) return;
      const orgData = await orgRes.json();
      setOrgs(orgData.organizations || []);
      setActiveOrgId(orgData.activeOrganizationId || "");
      setActiveRole(orgData.activeRole || "member");
      setSchemaPending(false);

      const memRes = await fetch("/api/organizations/members");
      if (memRes.ok) {
        const memData = await memRes.json();
        setMembers(memData.members || []);
        setInvites(memData.invites || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadOrgsAndMembers();
  }, [loadOrgsAndMembers]);

  const handleSwitchOrg = async (orgId: string) => {
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "switch", organizationId: orgId }),
    });
    if (res.ok) {
      setFeedback("Organização ativa alterada.");
      await loadOrgsAndMembers();
    }
  };

  const handleCreateOrg = async () => {
    if (!newOrgName.trim()) return;
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newOrgName.trim() }),
    });
    if (res.ok) {
      setNewOrgName("");
      setFeedback("Nova organização criada e selecionada.");
      await loadOrgsAndMembers();
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim()) return;
    const res = await fetch("/api/organizations/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setInviteEmail("");
      setFeedback(
        data.emailSent
          ? "Convite criado e enviado por e-mail!"
          : "Convite criado! Copie o link na lista abaixo."
      );
      await loadOrgsAndMembers();
    } else {
      setFeedback(data.error || "Erro ao convidar membro");
    }
  };

  const handleResendInvite = async (inviteId: string) => {
    const res = await fetch("/api/organizations/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resend", inviteId }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setFeedback(
        data.emailSent
          ? "Convite reenviado por e-mail!"
          : "Link de convite pronto para copiar."
      );
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    const res = await fetch(
      `/api/organizations/members?inviteId=${encodeURIComponent(inviteId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setFeedback("Convite cancelado.");
      await loadOrgsAndMembers();
    }
  };

  const handleCopyInviteLink = async (inv: InviteItem) => {
    const url = `${window.location.origin}/convite/${inv.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInviteId(inv.id);
      setTimeout(() => setCopiedInviteId(null), 2000);
    } catch {}
  };

  const handleRoleChange = async (memberId: string, role: string) => {
    const res = await fetch("/api/organizations/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId, role }),
    });
    if (res.ok) await loadOrgsAndMembers();
  };

  const handleToggleMemberModule = async (member: MemberItem, key: ModuleKey) => {
    if (!member.allowed_modules || member.role === "owner") return;
    const nextModules: ModulePermissions = {
      ...member.allowed_modules,
      [key]: !member.allowed_modules[key],
    };
    setMembers((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, allowed_modules: nextModules } : m))
    );
    const res = await fetch("/api/organizations/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        memberId: member.id,
        role: member.role,
        allowedModules: nextModules,
      }),
    });
    if (!res.ok) {
      await loadOrgsAndMembers();
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    const res = await fetch(`/api/organizations/members?memberId=${encodeURIComponent(memberId)}`, {
      method: "DELETE",
    });
    if (res.ok) await loadOrgsAndMembers();
  };

  if (schemaPending) {
    return (
      <DarkCard variant="container" className="space-y-3">
        <h3 className="text-lg font-extrabold text-[#18181b]">Equipe & Organizações</h3>
        <p className="text-xs text-[#64748b] leading-relaxed">
          As migrations SQL multi-tenant (<code className="text-[#6c63ff]">supabase/schema_v2_consolidated.sql</code>) ainda não foram aplicadas no seu projeto Supabase. Após executar o SQL no Supabase Dashboard, este painel habilitará múltiplas organizações, convites e controle de papéis automaticamente.
        </p>
      </DarkCard>
    );
  }

  return (
    <div className="space-y-6">
      <DarkCard variant="container" className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#6c63ff]" />
            <h3 className="text-lg font-extrabold text-[#18181b]">Organizações (Empresas)</h3>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#ece8fd] text-[#4c1d95] uppercase">
            Seu papel: {activeRole}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {orgs.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => handleSwitchOrg(o.id)}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                o.id === activeOrgId
                  ? "bg-[#ece8fd] border-[#6c63ff] shadow-xs"
                  : "bg-[#f8f9fc] border-[#eef0f6] hover:border-[#6c63ff]/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#18181b]">{o.name}</span>
                {o.id === activeOrgId && <CheckCircle2 className="w-4 h-4 text-[#6c63ff]" />}
              </div>
              <span className="text-[11px] font-semibold text-[#64748b] uppercase mt-1 block">
                {o.role}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <div className="w-64">
            <Input
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="Nome da nova organização..."
            />
          </div>
          <Button variant="primary" onClick={handleCreateOrg}>
            <Plus className="w-4 h-4 mr-1" />
            Criar organização
          </Button>
        </div>
      </DarkCard>

      <DarkCard variant="container" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#6c63ff]" />
            <h3 className="text-lg font-extrabold text-[#18181b]">Membros & Permissões</h3>
          </div>
          {(activeRole === "owner" || activeRole === "admin") && (
            <Button variant="primary" size="sm" onClick={() => setInviteModalOpen(true)}>
              <Plus className="w-3.5 h-3.5 mr-1" />
              Adicionar membro (E-mail / WhatsApp)
            </Button>
          )}
        </div>

        {(activeRole === "owner" || activeRole === "admin") && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-64">
                <Input
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="email@empresa.com"
                />
              </div>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as InviteRole)}
                className="h-10 px-3 rounded-full border border-[#eef0f6] bg-white text-xs font-bold text-[#18181b]"
              >
                {INVITABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <Button variant="primary" onClick={handleInvite}>
                Enviar convite
              </Button>
            </div>
            <p className="text-[11px] text-[#64748b] bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-2">
              <strong className="text-[#18181b]">{ROLE_LABELS[inviteRole]}:</strong>{" "}
              {ROLE_DESCRIPTIONS[inviteRole]}
            </p>
          </div>
        )}

        {feedback && (
          <p className="text-xs font-bold text-[#6c63ff] bg-[#ece8fd] px-3 py-2 rounded-xl">
            {feedback}
          </p>
        )}

        <div className="space-y-2">
          {members.map((m) => {
            const isEditingPerms = editingMemberId === m.id;
            const isOwnerMember = normalizeOrgRole(m.role) === "owner";
            return (
            <div
              key={m.id}
              className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#18181b]">
                    {m.profile?.full_name || m.profile?.email || m.user_id}
                  </p>
                  {(m.profile?.email || m.profile?.phone_canonical) && (
                    <p className="text-[11px] text-[#64748b]">
                      {[m.profile?.email, m.profile?.phone_canonical].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {!isOwnerMember && (activeRole === "owner" || activeRole === "admin") && (
                    <button
                      type="button"
                      onClick={() => setEditingMemberId(isEditingPerms ? null : m.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                        isEditingPerms
                          ? "bg-[#6c63ff] text-white border-[#6c63ff]"
                          : "bg-white text-[#475569] border-[#eef0f6] hover:border-[#6c63ff]"
                      }`}
                    >
                      <Shield className="w-3 h-3" />
                      <span>Módulos</span>
                    </button>
                  )}
                  <select
                    value={normalizeOrgRole(m.role)}
                    disabled={activeRole !== "owner" && activeRole !== "admin"}
                    onChange={(e) => handleRoleChange(m.id, e.target.value)}
                    className="h-8 px-2.5 rounded-full border border-[#eef0f6] bg-white text-[11px] font-bold"
                  >
                    {ALL_ORG_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  {(activeRole === "owner" || activeRole === "admin") && !isOwnerMember && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m.id)}
                      className="w-8 h-8 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                      title="Remover membro"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isEditingPerms && m.allowed_modules && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 pt-2 border-t border-[#eef0f6]">
                  {MODULE_METADATA.filter(
                    (mod) => mod.key !== "team" || normalizeOrgRole(m.role) === "admin"
                  ).map((mod) => {
                    const enabled = Boolean(m.allowed_modules?.[mod.key]);
                    return (
                      <button
                        key={mod.key}
                        type="button"
                        onClick={() => handleToggleMemberModule(m, mod.key)}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                          enabled
                            ? "bg-[#f1effe] border-[#6c63ff]/35 text-[#18181b]"
                            : "bg-white border-[#eef0f6] text-[#94a3b8]"
                        }`}
                      >
                        <span className="truncate">{mod.label}</span>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            enabled ? "bg-[#6c63ff]" : "bg-[#cbd5e1]"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            );
          })}
        </div>

        {invites.length > 0 && (
          <div className="pt-2 space-y-2">
            <span className="text-[11px] font-bold uppercase text-[#94a3b8]">
              Convites pendentes
            </span>
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="text-xs flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-white border border-[#eef0f6]"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#18181b] truncate">{inv.email}</p>
                  <span className="text-[10.5px] font-semibold text-[#6c63ff]">
                    {ROLE_LABELS[normalizeOrgRole(inv.role)]}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyInviteLink(inv)}
                    className="px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#18181b] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedInviteId === inv.id ? "Copiado!" : "Copiar link"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResendInvite(inv.id)}
                    className="px-3 py-1.5 rounded-full bg-[#f1effe] hover:bg-[#e3dffe] text-[#6c63ff] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>Reenviar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRevokeInvite(inv.id)}
                    title="Cancelar convite"
                    className="w-7 h-7 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </DarkCard>

      <InviteMemberModal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        onInvited={() => {
          void loadOrgsAndMembers();
        }}
      />
    </div>
  );
};

export const MigrationAndBackupPanel: React.FC = () => {
  const [runs, setRuns] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/migrate-v2");
      if (res.ok) {
        const data = await res.json();
        setRuns(data.runs || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const handleRunMigration = async () => {
    setBusy(true);
    setStatusMsg("Executando snapshot + migração relacional com reconciliação...");
    try {
      const res = await fetch("/api/admin/migrate-v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "migrate" }),
      });
      const data = await res.json();
      setStatusMsg(data.ok ? "Migração concluída e reconciliada!" : data.error || "Falha na migração");
      await loadRuns();
    } finally {
      setBusy(false);
    }
  };

  const handleMigrateDocsToCloud = async () => {
    setBusy(true);
    setStatusMsg("Enviando documentos locais do IndexedDB para o Supabase Storage...");
    try {
      const rep = await migrateLocalIndexedDbToCloud();
      setStatusMsg(
        `Documentos: ${rep.totalLocal} encontrados, ${rep.verified} verificados na nuvem, ${rep.failed} falhas.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (runId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/migrate-v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rollback", runId }),
      });
      const data = await res.json();
      setStatusMsg(
        data.ok
          ? `Rollback concluído (${data.restoredKvCount} registros restaurados).`
          : data.error || "Erro no rollback"
      );
      await loadRuns();
    } finally {
      setBusy(false);
    }
  };

  return (
    <DarkCard variant="container" className="space-y-5">
      <div className="flex items-center gap-2.5">
        <Database className="w-5 h-5 text-[#6c63ff]" />
        <h3 className="text-lg font-extrabold text-[#18181b]">Migração Relacional, Storage & Rollback</h3>
      </div>

      <p className="text-xs text-[#64748b] leading-relaxed">
        Migre os dados de <code className="text-[#6c63ff]">workspace_kv</code> para as tabelas relacionais com snapshot automático, reconciliação por módulo e envio seguro dos arquivos do IndexedDB para o Supabase Storage.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={busy} onClick={handleRunMigration}>
          <Database className="w-4 h-4 mr-1.5" />
          Executar Migração V2 + Reconciliação
        </Button>
        <Button variant="secondary" disabled={busy} onClick={handleMigrateDocsToCloud}>
          <CloudUpload className="w-4 h-4 mr-1.5" />
          Migrar Documentos (IndexedDB → Nuvem)
        </Button>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#ece8fd] text-[#4c1d95] text-xs font-bold">
          {statusMsg}
        </div>
      )}

      {runs.length > 0 && (
        <div className="space-y-2 pt-2">
          <span className="text-[11px] font-bold uppercase text-[#94a3b8]">Histórico de Execuções</span>
          {runs.map((r) => (
            <div
              key={r.id}
              className="p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] flex items-center justify-between gap-3"
            >
              <div className="text-xs">
                <p className="font-bold text-[#18181b]">
                  {r.migration_name} · <span className="text-[#6c63ff] uppercase">{r.status}</span>
                </p>
                <p className="text-[11px] text-[#64748b]">
                  {new Date(r.created_at).toLocaleString("pt-BR")}
                </p>
              </div>
              {r.status === "completed" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRollback(r.id)}
                  className="px-3 py-1.5 rounded-full bg-white border border-[#eef0f6] hover:border-red-300 text-xs font-bold text-red-600 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Rollback
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </DarkCard>
  );
};
