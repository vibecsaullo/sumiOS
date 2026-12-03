"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Download,
  Database,
  FileSpreadsheet,
  AlertTriangle,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { canDeleteWorkspace } from "@/lib/auth/rbac";

interface BackupRow {
  id: string;
  label: string;
  size_bytes: number;
  record_counts: Record<string, number>;
  created_at: string;
}

export const WorkspaceBackupPanel: React.FC = () => {
  const { organizations, activeOrganizationId, activeRole } = useAuthProfile();
  const activeOrg = organizations.find((o) => o.id === activeOrganizationId);
  const orgName = activeOrg?.name || "Workspace atual";
  const isOwner = canDeleteWorkspace(activeRole);
  const canDelete = isOwner && organizations.length > 1;

  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [dangerMode, setDangerMode] = useState<"reset" | "delete" | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [dangerError, setDangerError] = useState<string | null>(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/organizations/backup", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setBackups(json.backups || []);
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    loadBackups();
  }, [loadBackups, activeOrganizationId]);

  const triggerDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/organizations/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", label: `Backup ${orgName}` }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback(json.error || "Erro ao gerar backup.");
      } else {
        if (json.snapshot) {
          const slug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          triggerDownload(
            `backup-${slug}-${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify(json.snapshot, null, 2)
          );
        }
        setFeedback(
          json.warning || "Backup do workspace gerado e baixado com sucesso!"
        );
        await loadBackups();
      }
    } catch {
      setFeedback("Erro de conexão ao gerar backup.");
    }
    setBusy(false);
  };

  const handleDangerAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dangerMode) return;
    if (confirmText.trim() !== orgName) {
      setDangerError(`Digite exatamente "${orgName}" para confirmar.`);
      return;
    }

    setBusy(true);
    setDangerError(null);
    try {
      const res = await fetch("/api/organizations/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: dangerMode === "reset" ? "reset" : "delete_workspace",
          confirmName: confirmText.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDangerError(json.error || "Não foi possível concluir a operação.");
        setBusy(false);
        return;
      }
      window.location.reload();
    } catch {
      setDangerError("Erro de conexão.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <DarkCard variant="container" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#6c63ff]" />
            <div>
              <h3 className="text-lg font-extrabold text-[#18181b]">
                Backup Individual · {orgName}
              </h3>
              <p className="text-xs text-[#64748b]">
                Snapshot isolado contendo apenas os dados deste workspace.
              </p>
            </div>
          </div>

          <Button variant="primary" disabled={busy} onClick={handleCreateBackup}>
            <Download className="w-4 h-4 mr-1.5" />
            {busy ? "Gerando..." : "Gerar Backup Agora"}
          </Button>
        </div>

        {feedback && (
          <div className="p-3 rounded-2xl bg-[#f1effe] text-[#4c1d95] text-xs font-bold">
            {feedback}
          </div>
        )}

        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8]">
            Histórico de backups deste workspace
          </span>
          {loading ? (
            <p className="text-xs text-[#94a3b8]">Carregando backups...</p>
          ) : backups.length === 0 ? (
            <p className="text-xs text-[#64748b] bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl p-4">
              Nenhum backup salvo ainda para {orgName}. Clique em &quot;Gerar Backup Agora&quot; para criar o primeiro snapshot.
            </p>
          ) : (
            <div className="space-y-2">
              {backups.map((b) => {
                const kb = Math.max(1, Math.round((b.size_bytes || 0) / 1024));
                const counts = b.record_counts || {};
                const summary = `${counts.leads || 0} leads · ${counts.deals || 0} negócios · ${counts.clients || 0} clientes · ${counts.projects || 0} projetos`;
                return (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6]"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#18181b]">
                        {b.label} · {kb} KB
                      </p>
                      <p className="text-[11px] text-[#64748b]">
                        {new Date(b.created_at).toLocaleString("pt-BR")} — {summary}
                      </p>
                    </div>
                    <a
                      href={`/api/organizations/backup?id=${encodeURIComponent(b.id)}`}
                      className="px-3.5 py-1.5 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-xs font-bold text-[#18181b] inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-[#6c63ff]" />
                      <span>Baixar JSON</span>
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Exportação rápida em CSV */}
        <div className="pt-3 border-t border-[#eef0f6] space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] block">
            Exportação rápida em CSV ({orgName})
          </span>
          <div className="flex flex-wrap gap-2">
            {[
              { id: "clients", label: "Clientes (.csv)" },
              { id: "leads", label: "Leads (.csv)" },
              { id: "deals", label: "Negócios (.csv)" },
              { id: "projects", label: "Projetos (.csv)" },
            ].map((item) => (
              <a
                key={item.id}
                href={`/api/organizations/backup?csv=${item.id}`}
                className="px-3.5 py-1.5 rounded-full bg-[#f8f9fc] border border-[#eef0f6] hover:border-[#6c63ff] text-xs font-bold text-[#18181b] inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#6c63ff]" />
                <span>{item.label}</span>
              </a>
            ))}
          </div>
        </div>
      </DarkCard>

      {/* Zona de Perigo (Isolada por Workspace) */}
      <DarkCard variant="container" className="space-y-4 border border-red-200/80">
        <div className="flex items-center gap-2 text-red-600">
          <AlertTriangle className="w-5 h-5" />
          <h3 className="text-base font-extrabold">Zona de Perigo · {orgName}</h3>
        </div>
        <p className="text-xs text-[#64748b] leading-relaxed">
          As ações abaixo afetam <strong>exclusivamente</strong> o workspace{" "}
          <strong className="text-[#18181b]">{orgName}</strong> e não interferem em nenhum outro workspace.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setDangerMode("reset");
              setConfirmText("");
              setDangerError(null);
            }}
            className="px-4 py-2 rounded-full border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Resetar dados do workspace</span>
          </button>

          <button
            type="button"
            disabled={!canDelete}
            title={
              !isOwner
                ? "Apenas o proprietário pode excluir o workspace"
                : organizations.length <= 1
                ? "Não é possível excluir seu único workspace ativo"
                : "Excluir este workspace permanentemente"
            }
            onClick={() => {
              setDangerMode("delete");
              setConfirmText("");
              setDangerError(null);
            }}
            className="px-4 py-2 rounded-full border border-red-300 bg-red-50 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed text-red-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir workspace</span>
          </button>
        </div>

        {dangerMode && (
          <form
            onSubmit={handleDangerAction}
            className="mt-3 p-4 rounded-2xl bg-red-50/70 border border-red-200 space-y-3"
          >
            <p className="text-xs font-bold text-red-900">
              {dangerMode === "reset"
                ? `Para resetar todos os dados operacionais de "${orgName}", digite o nome exato do workspace:`
                : `Para excluir permanentemente "${orgName}", digite o nome exato do workspace:`}
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={orgName}
              className="w-full max-w-sm bg-white border border-red-200 rounded-xl px-3.5 py-2 text-xs text-[#18181b] outline-none"
            />
            {dangerError && (
              <p className="text-xs font-semibold text-red-600">{dangerError}</p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                {busy ? "Processando..." : "Confirmar"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setDangerMode(null)}
                className="px-4 py-2 rounded-full text-xs font-bold text-[#64748b] hover:bg-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </DarkCard>
    </div>
  );
};
