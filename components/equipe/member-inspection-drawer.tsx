"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Shield,
  Briefcase,
  DollarSign,
  History,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  Search,
} from "lucide-react";
import { SlidingSegmentedControl } from "@/components/motion";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import {
  MODULE_METADATA,
  ROLE_LABELS,
  normalizeOrgRole,
  type ModuleKey,
  type ModulePermissions,
} from "@/lib/auth/rbac";

interface TeamMemberSummary {
  id: string;
  userId: string;
  name: string;
}

interface MemberInspectionDrawerProps {
  userId: string | null;
  teamMembers: TeamMemberSummary[];
  onClose: () => void;
  onUpdated: () => void;
}

type DrawerTab = "perms" | "wallet" | "sales" | "audit";

export const MemberInspectionDrawer: React.FC<MemberInspectionDrawerProps> = ({
  userId,
  teamMembers,
  onClose,
  onUpdated,
}) => {
  const { maskCurrency } = usePrivacy();
  const [tab, setTab] = useState<DrawerTab>("perms");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [walletSearch, setWalletSearch] = useState("");
  const [transferTarget, setTransferTarget] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadInspection = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/equipe/members/${encodeURIComponent(userId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {}
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    setTab("perms");
    setWalletSearch("");
    if (userId) {
      void loadInspection();
    } else {
      setData(null);
    }
  }, [userId, loadInspection]);

  if (!userId || typeof document === "undefined") return null;

  const member = data?.member;
  const isOwner = member?.role === "owner";

  const handleToggleModule = async (key: ModuleKey) => {
    if (!member || isOwner) return;
    if (key === "team" && member.role !== "admin") return;

    const nextModules: ModulePermissions = {
      ...member.allowedModules,
      [key]: !member.allowedModules[key],
    };
    setData((prev: any) => ({
      ...prev,
      member: { ...prev.member, allowedModules: nextModules },
    }));

    await fetch("/api/organizations/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        memberId: member.id,
        role: member.role,
        allowedModules: nextModules,
      }),
    });
    onUpdated();
  };

  const handleToggleStatus = async () => {
    if (!member || isOwner) return;
    const nextStatus = member.status === "suspended" ? "active" : "suspended";
    await fetch("/api/organizations/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        memberId: member.id,
        role: member.role,
        status: nextStatus,
      }),
    });
    await loadInspection();
    onUpdated();
  };

  const handleTransferCard = async (item: { dealId?: string; leadId?: string; key: string }) => {
    const newOwnerId = transferTarget[item.key];
    if (!newOwnerId || !userId) return;
    setBusyId(item.key);
    await fetch(`/api/equipe/members/${encodeURIComponent(userId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        newOwnerId,
        dealId: item.dealId,
        leadId: item.leadId,
      }),
    });
    setBusyId(null);
    await loadInspection();
    onUpdated();
  };

  const handleReviewSale = async (saleId: string, auditStatus: "verified" | "disputed") => {
    setBusyId(saleId);
    await fetch(`/api/equipe/sales/${encodeURIComponent(saleId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auditStatus }),
    });
    setBusyId(null);
    await loadInspection();
    onUpdated();
  };

  const fmtBRL = (cents: number) =>
    maskCurrency(
      (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    );

  const otherMembers = teamMembers.filter((m) => m.userId !== userId);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/55 backdrop-blur-sm"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-2xl h-dvh bg-[#f8f9fc] border-l border-[#eef0f6] shadow-2xl z-10 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b border-[#eef0f6] px-5 sm:px-7 py-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[#f1effe] text-[#6c63ff] font-extrabold text-sm flex items-center justify-center overflow-hidden shrink-0">
              {member?.avatarUrl ? (
                <img src={member.avatarUrl} alt={member.fullName} className="w-full h-full object-cover" />
              ) : (
                (member?.fullName || "M").slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-[#18181b] truncate">
                  {member?.fullName || "Carregando membro..."}
                </h2>
                {member?.roleLabel && (
                  <span className="px-2 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff] text-[10px] font-bold uppercase shrink-0">
                    {member.roleLabel}
                  </span>
                )}
              </div>
              {member?.email && (
                <p className="text-xs text-[#64748b] truncate">
                  {[member.email, member.phoneCanonical].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="bg-white border-b border-[#eef0f6] px-5 sm:px-7 py-2.5 overflow-x-auto no-scrollbar">
          <SlidingSegmentedControl
            layoutId="member-inspection-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { id: "perms", label: "Cadastro & Permissões", icon: <Shield className="w-3.5 h-3.5" /> },
              { id: "wallet", label: "Cards & Carteira", icon: <Briefcase className="w-3.5 h-3.5" /> },
              { id: "sales", label: "Vendas", icon: <DollarSign className="w-3.5 h-3.5" /> },
              { id: "audit", label: "Auditoria", icon: <History className="w-3.5 h-3.5" /> },
            ]}
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
          {loading && !data ? (
            <div className="py-16 text-center text-xs font-semibold text-[#64748b]">
              Carregando inspeção 360°...
            </div>
          ) : tab === "perms" && member ? (
            <div className="space-y-5">
              <div className="bg-white border border-[#eef0f6] rounded-[22px] p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#94a3b8]">Nome completo</span>
                  <p className="font-bold text-[#18181b] mt-0.5">{member.fullName}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#94a3b8]">E-mail</span>
                  <p className="font-bold text-[#18181b] mt-0.5">{member.email || "—"}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#94a3b8]">WhatsApp</span>
                  <p className="font-bold text-[#18181b] mt-0.5">{member.phoneCanonical || "Não informado"}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#94a3b8]">Entrada no workspace</span>
                  <p className="font-bold text-[#18181b] mt-0.5">
                    {member.joinedAt ? new Date(member.joinedAt).toLocaleDateString("pt-BR") : "—"}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-[#eef0f6] rounded-[22px] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#18181b]">
                    Módulos Liberados ({ROLE_LABELS[normalizeOrgRole(member.role)]})
                  </h3>
                  {isOwner && (
                    <span className="text-[10.5px] font-bold text-[#6c63ff]">
                      Owner possui acesso integral imutável
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {MODULE_METADATA.filter(
                    (mod) => mod.key !== "team" || member.role === "owner" || member.role === "admin"
                  ).map((mod) => {
                    const enabled = Boolean(member.allowedModules?.[mod.key]);
                    const locked = isOwner || (mod.key === "team" && member.role !== "admin");
                    return (
                      <button
                        key={mod.key}
                        type="button"
                        disabled={locked}
                        onClick={() => void handleToggleModule(mod.key)}
                        className={`flex items-center justify-between gap-2 p-3 rounded-2xl border text-left transition-colors ${
                          locked ? "opacity-80 cursor-not-allowed" : "cursor-pointer"
                        } ${
                          enabled
                            ? "bg-[#f1effe]/60 border-[#6c63ff]/30 text-[#18181b]"
                            : "bg-[#f8f9fc] border-[#eef0f6] text-[#94a3b8]"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{mod.label}</p>
                          <p className="text-[10px] text-[#64748b] truncate">{mod.description}</p>
                        </div>
                        <span
                          className={`w-8 h-4.5 rounded-full p-0.5 flex items-center shrink-0 transition-colors ${
                            enabled ? "bg-[#6c63ff] justify-end" : "bg-[#cbd5e1] justify-start"
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isOwner && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleToggleStatus()}
                    className={`px-4 py-2 rounded-full text-xs font-bold border cursor-pointer ${
                      member.status === "suspended"
                        ? "bg-[#d8f3e5] border-[#16a34a]/30 text-[#14532d]"
                        : "bg-red-50 border-red-200 text-red-700"
                    }`}
                  >
                    {member.status === "suspended" ? "Reativar acesso do membro" : "Suspender acesso"}
                  </button>
                </div>
              )}
            </div>
          ) : tab === "wallet" ? (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={walletSearch}
                  onChange={(e) => setWalletSearch(e.target.value)}
                  placeholder="Filtrar cards da carteira..."
                  className="w-full bg-white border border-[#eef0f6] rounded-full pl-9 pr-4 py-2 text-xs outline-none"
                />
              </div>

              {(data?.wallet?.deals || []).length === 0 && (data?.wallet?.leads || []).length === 0 ? (
                <div className="bg-white border border-[#eef0f6] rounded-[22px] p-8 text-center text-xs text-[#64748b]">
                  Nenhum card ou lead vinculado a este membro no momento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(data?.wallet?.deals || [])
                    .filter((d: any) =>
                      String(d.title || "").toLowerCase().includes(walletSearch.toLowerCase())
                    )
                    .map((d: any) => {
                      const key = `deal-${d.id}`;
                      return (
                        <div
                          key={key}
                          className="bg-white border border-[#eef0f6] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[#18181b] truncate">{d.title}</p>
                            <p className="text-[11px] text-[#64748b]">
                              {d.stage_name} · {fmtBRL(Number(d.amount_cents || 0))}
                            </p>
                          </div>
                          {otherMembers.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={transferTarget[key] || ""}
                                onChange={(e) =>
                                  setTransferTarget((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="h-8 px-2.5 rounded-full border border-[#eef0f6] bg-[#f8f9fc] text-[11px] font-semibold"
                              >
                                <option value="">Transferir para...</option>
                                {otherMembers.map((tm) => (
                                  <option key={tm.userId} value={tm.userId}>
                                    {tm.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!transferTarget[key] || busyId === key}
                                onClick={() => void handleTransferCard({ dealId: d.id, key })}
                                className="px-3 py-1.5 rounded-full bg-[#18181b] hover:bg-[#6c63ff] disabled:opacity-40 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                <span>Transferir</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          ) : tab === "sales" ? (
            <div className="space-y-2.5">
              {(data?.sales || []).length === 0 ? (
                <div className="bg-white border border-[#eef0f6] rounded-[22px] p-8 text-center text-xs text-[#64748b]">
                  Nenhuma venda registrada no sales_ledger para este membro.
                </div>
              ) : (
                (data?.sales || []).map((s: any) => (
                  <div
                    key={s.id}
                    className="bg-white border border-[#eef0f6] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-extrabold text-[#18181b] tabular-nums">
                        {fmtBRL(Number(s.amount_cents || 0))}
                      </p>
                      <p className="text-[11px] text-[#64748b]">
                        Fechada em {new Date(s.closed_at).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                          s.audit_status === "disputed"
                            ? "bg-red-100 text-red-700"
                            : "bg-[#d8f3e5] text-[#14532d]"
                        }`}
                      >
                        {s.audit_status === "disputed" ? "Contestada" : "Conferida"}
                      </span>
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() =>
                          void handleReviewSale(
                            s.id,
                            s.audit_status === "disputed" ? "verified" : "disputed"
                          )
                        }
                        className="px-3 py-1 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[11px] font-bold text-[#18181b] cursor-pointer"
                      >
                        {s.audit_status === "disputed" ? "Aprovar" : "Contestar"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {(data?.auditLogs || []).length === 0 ? (
                <div className="bg-white border border-[#eef0f6] rounded-[22px] p-8 text-center text-xs text-[#64748b]">
                  Nenhum evento de auditoria registrado ainda para este membro.
                </div>
              ) : (
                (data?.auditLogs || []).map((log: any) => (
                  <div
                    key={log.id}
                    className="bg-white border border-[#eef0f6] rounded-2xl p-3.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {log.action_type === "DELETE" ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#6c63ff] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-[#18181b]">
                          {log.action_type} · {log.entity_type}
                        </p>
                        <p className="text-[11px] text-[#64748b] truncate">
                          ID: {log.entity_id || "—"}
                        </p>
                      </div>
                    </div>
                    <span className="type-mono text-[10px] text-[#94a3b8] shrink-0">
                      {new Date(log.created_at).toLocaleString("pt-BR")}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
};
