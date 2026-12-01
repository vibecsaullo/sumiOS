"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  ShieldCheck,
  RefreshCw,
  Trash2,
  History,
  Upload,
  RotateCcw,
  AlertTriangle,
  WifiOff,
  X,
  CheckCircle2,
  Cloud,
} from "lucide-react";
import {
  subscribeDocumentSyncStatus,
  processDocumentUploadQueue,
  saveDocumentBlob,
  getDocumentBlob,
  deleteDocumentBlob,
  type DocumentQueueSummary,
} from "@/lib/document-storage";
import type { StoredDocument } from "./types";

interface DocumentVersionRow {
  id: string;
  version_number: number;
  storage_path: string;
  size_bytes: number;
  checksum_sha256: string;
  change_note?: string;
  created_at: string;
  backup?: {
    id: string;
    provider: string;
    status: "pending" | "verified" | "failed";
    verified_at?: string;
    error_text?: string;
  } | null;
}

interface CloudDocSummary {
  id: string;
  external_id: string;
  name: string;
  category: StoredDocument["category"];
  file_type: StoredDocument["fileType"];
  size_label: string;
  client_name: string;
  current_version: number;
  sync_status: string;
  deleted_at?: string | null;
  versions: DocumentVersionRow[];
}

interface ProtectionPanelProps {
  activeVersionDoc: StoredDocument | null;
  onCloseVersionModal: () => void;
  onDocumentRestoredFromTrash: (doc: StoredDocument) => void;
  onVersionUpdated: (docId: string) => void;
}

export const DocumentProtectionPanel: React.FC<ProtectionPanelProps> = ({
  activeVersionDoc,
  onCloseVersionModal,
  onDocumentRestoredFromTrash,
  onVersionUpdated,
}) => {
  const [queue, setQueue] = useState<DocumentQueueSummary>({
    pendingCount: 0,
    errorCount: 0,
    uploadingCount: 0,
    isOnline: true,
    items: [],
  });
  const [cloudStatus, setCloudStatus] = useState<{
    schemaReady: boolean;
    providerConfigured: boolean;
    provider: string;
    lastVerifiedBackupAt: string | null;
    stats: {
      activeCount: number;
      trashCount: number;
      versionsCount: number;
      verifiedBackups: number;
      failedBackups: number;
    };
    documents: CloudDocSummary[];
    trash: CloudDocSummary[];
  } | null>(null);

  const [trashOpen, setTrashOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const newVersionInputRef = useRef<HTMLInputElement | null>(null);

  const loadCloudStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/documents/backups");
      if (res.ok) {
        const data = await res.json();
        setCloudStatus(data);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const unsub = subscribeDocumentSyncStatus((s) => {
      setQueue(s);
      if (s.uploadingCount === 0) {
        void loadCloudStatus();
      }
    });
    void loadCloudStatus();
    return () => unsub();
  }, [loadCloudStatus]);

  const handleRetryQueueAndBackup = async () => {
    setBusy(true);
    setStatusBanner("Sincronizando fila pendente e verificando backups...");
    try {
      await processDocumentUploadQueue();
      if (cloudStatus?.providerConfigured) {
        const res = await fetch("/api/documents/backups", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "backup_pending" }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setStatusBanner(
            `Sincronização concluída: ${data.backedUp || 0} backup(s) verificado(s), ${data.failed || 0} falha(s).`
          );
        }
      } else {
        setStatusBanner("Fila sincronizada com o Supabase Storage.");
      }
      await loadCloudStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFromTrash = async (item: CloudDocSummary) => {
    setBusy(true);
    try {
      const res = await fetch("/api/documents/cloud", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_trash", docId: item.external_id }),
      });
      if (res.ok) {
        onDocumentRestoredFromTrash({
          id: item.external_id,
          name: item.name,
          category: item.category || "assets",
          fileType: item.file_type || "other",
          size: item.size_label || "—",
          clientName: item.client_name || "Estúdio",
          uploadedAt: new Intl.DateTimeFormat("pt-BR", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }).format(new Date()),
        });
        await loadCloudStatus();
        setStatusBanner(`"${item.name}" restaurado da lixeira!`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePermanentPurge = async (item: CloudDocSummary) => {
    setBusy(true);
    try {
      const res = await deleteDocumentBlob(item.external_id, true);
      if (res.ok) {
        await loadCloudStatus();
        setStatusBanner(`"${item.name}" excluído definitivamente.`);
      } else {
        setStatusBanner(res.error || "Apenas owner/admin pode excluir definitivamente.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUploadNewVersion = async (file: File) => {
    if (!activeVersionDoc) return;
    setBusy(true);
    try {
      await saveDocumentBlob(activeVersionDoc.id, file, {
        name: activeVersionDoc.name,
        category: activeVersionDoc.category,
        fileType: activeVersionDoc.fileType,
        sizeLabel: activeVersionDoc.size,
        clientName: activeVersionDoc.clientName,
        changeNote: `Nova versão enviada (${file.name})`,
      });
      onVersionUpdated(activeVersionDoc.id);
      await loadCloudStatus();
      setStatusBanner(`Nova versão de "${activeVersionDoc.name}" enviada e verificada!`);
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreVersion = async (docId: string, versionNumber: number) => {
    setBusy(true);
    try {
      const res = await fetch("/api/documents/cloud", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_version", docId, versionNumber }),
      });
      if (res.ok) {
        onVersionUpdated(docId);
        await loadCloudStatus();
        setStatusBanner(`Versão v${versionNumber} restaurada como atual!`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFromBackup = async (versionId: string, docExternalId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/documents/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_from_backup", versionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        onVersionUpdated(docExternalId);
        await loadCloudStatus();
        setStatusBanner(`Versão v${data.versionNumber} restaurada do backup independente (SHA-256 verificado)!`);
      } else {
        setStatusBanner(data.error || "Falha ao restaurar do backup independente");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadVersion = async (docExternalId: string, versionNumber: number, name: string) => {
    const blob = await getDocumentBlob(docExternalId, versionNumber);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `v${versionNumber}-${name}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const activeCloudDoc = activeVersionDoc
    ? cloudStatus?.documents.find((d) => d.external_id === activeVersionDoc.id)
    : null;

  return (
    <>
      {/* Painel de Controle de Proteção & Sincronização */}
      <div className="bg-white border border-[#eef0f6] rounded-[22px] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              !queue.isOnline
                ? "bg-[#ffe9a8] text-[#78350f]"
                : queue.errorCount > 0
                ? "bg-[#ffdcd5] text-[#991b1b]"
                : "bg-[#e5f9ed] text-[#15803d]"
            }`}
          >
            {!queue.isOnline ? (
              <WifiOff className="w-4 h-4" />
            ) : queue.errorCount > 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-[#18181b]">
                {!queue.isOnline
                  ? "Offline — uploads na fila resiliente"
                  : queue.uploadingCount > 0
                  ? `Enviando ${queue.uploadingCount} arquivo(s)...`
                  : queue.pendingCount > 0
                  ? `${queue.pendingCount} arquivo(s) aguardando sincronização`
                  : queue.errorCount > 0
                  ? `${queue.errorCount} falha(s) aguardando nova tentativa`
                  : "Documentos sincronizados na nuvem (SHA-256)"}
              </span>

              {cloudStatus && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    cloudStatus.providerConfigured
                      ? "bg-[#ece8fd] text-[#4c1d95]"
                      : "bg-[#f4f5f9] text-[#64748b]"
                  }`}
                >
                  {cloudStatus.providerConfigured
                    ? `Backup externo (${cloudStatus.provider.toUpperCase()}): ${cloudStatus.stats.verifiedBackups} verificado(s)`
                    : "Backup externo: não configurado"}
                </span>
              )}
            </div>

            <p className="text-[11px] text-[#64748b] mt-0.5">
              {cloudStatus?.lastVerifiedBackupAt
                ? `Último backup independente verificado: ${new Date(
                    cloudStatus.lastVerifiedBackupAt
                  ).toLocaleString("pt-BR")}`
                : "Versionamento automático ativo • Exclusões vão para a Lixeira segura"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleRetryQueueAndBackup}
            className="px-3.5 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#ece8fd] text-xs font-bold text-[#18181b] hover:text-[#6c63ff] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            <span>Sincronizar agora</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void loadCloudStatus();
              setTrashOpen(true);
            }}
            className="px-3.5 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#ffdcd5] text-xs font-bold text-[#475569] hover:text-[#991b1b] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Lixeira ({cloudStatus?.stats?.trashCount || 0})</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="px-4 py-2.5 rounded-2xl bg-[#ece8fd] text-[#4c1d95] text-xs font-bold flex items-center justify-between gap-2">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[#4c1d95]/70 hover:text-[#4c1d95] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modal: Histórico de Versões & Restauração */}
      {activeVersionDoc && (
        <div className="fixed inset-0 z-[100] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] border border-[#eef0f6] w-full max-w-2xl p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#eef0f6]">
              <div>
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-[#6c63ff]" />
                  <h3 className="text-lg font-extrabold text-[#18181b]">
                    Versões & Backup — {activeVersionDoc.name}
                  </h3>
                </div>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Nenhuma versão anterior é sobrescrita. Você pode subir uma nova versão ou restaurar qualquer histórico.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseVersionModal}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] flex items-center justify-center text-[#475569] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#f8f9fc] p-3.5 rounded-2xl border border-[#eef0f6]">
              <span className="text-xs font-bold text-[#18181b]">
                Atualizar arquivo mantendo histórico:
              </span>
              <div>
                <input
                  ref={newVersionInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadNewVersion(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => newVersionInputRef.current?.click()}
                  className="px-4 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Enviar nova versão</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {activeCloudDoc && activeCloudDoc.versions.length > 0 ? (
                activeCloudDoc.versions.map((v) => {
                  const isCurrent = v.version_number === activeCloudDoc.current_version;
                  return (
                    <div
                      key={v.id}
                      className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                        isCurrent
                          ? "bg-[#ece8fd]/50 border-[#6c63ff]/40"
                          : "bg-white border-[#eef0f6]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#18181b] text-white">
                            v{v.version_number}
                          </span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#e5f9ed] text-[#15803d]">
                              Atual
                            </span>
                          )}
                          {v.backup?.status === "verified" && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ece8fd] text-[#4c1d95] inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Backup {v.backup.provider.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-[#18181b] mt-1">
                          {v.change_note || `Versão ${v.version_number}`}
                        </p>
                        <p className="text-[10.5px] text-[#64748b] font-mono mt-0.5">
                          SHA-256: {v.checksum_sha256.slice(0, 18)}... ·{" "}
                          {Math.max(1, Math.round((v.size_bytes || 0) / 1024))} KB ·{" "}
                          {new Date(v.created_at).toLocaleString("pt-BR")}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadVersion(
                              activeVersionDoc.id,
                              v.version_number,
                              activeVersionDoc.name
                            )
                          }
                          className="px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[11px] font-bold text-[#18181b] cursor-pointer"
                        >
                          Baixar
                        </button>
                        {!isCurrent && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleRestoreVersion(activeVersionDoc.id, v.version_number)
                            }
                            className="px-3 py-1.5 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restaurar</span>
                          </button>
                        )}
                        {v.backup?.status === "verified" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleRestoreFromBackup(v.id, activeVersionDoc.id)
                            }
                            className="px-3 py-1.5 rounded-full bg-[#18181b] hover:bg-black text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            title="Restaurar cópia do backup externo"
                          >
                            <Cloud className="w-3 h-3" />
                            <span>Do Backup</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-center text-xs text-[#64748b] bg-[#f8f9fc] rounded-2xl">
                  Nenhuma versão sincronizada na nuvem ainda para este documento. Clique em{" "}
                  <strong>Sincronizar agora</strong> ou envie uma nova versão acima.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Lixeira Segura */}
      {trashOpen && (
        <div className="fixed inset-0 z-[100] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] border border-[#eef0f6] w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b]">Lixeira Segura</h3>
                <p className="text-xs text-[#64748b]">
                  Documentos excluídos ficam protegidos e podem ser restaurados a qualquer momento.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrashOpen(false)}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] flex items-center justify-center text-[#475569] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cloudStatus && cloudStatus.trash.length > 0 ? (
              <div className="space-y-2.5">
                {cloudStatus.trash.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#18181b] truncate">{item.name}</p>
                      <p className="text-[11px] text-[#64748b]">
                        v{item.current_version} · Excluído em{" "}
                        {item.deleted_at
                          ? new Date(item.deleted_at).toLocaleString("pt-BR")
                          : "—"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRestoreFromTrash(item)}
                        className="px-3 py-1.5 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restaurar</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handlePermanentPurge(item)}
                        className="px-3 py-1.5 rounded-full bg-white border border-red-200 hover:bg-red-50 text-red-600 text-[11px] font-bold cursor-pointer"
                      >
                        Purgar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-[#64748b] bg-[#f8f9fc] rounded-2xl">
                A lixeira está vazia.
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
