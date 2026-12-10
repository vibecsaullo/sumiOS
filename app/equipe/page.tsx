"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Users,
  UserPlus,
  DollarSign,
  MessageSquare,
  TrendingUp,
  AlertTriangle,
  Eye,
  Check,
  X,
} from "lucide-react";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { getOrgSwrCache, setOrgSwrCache } from "@/lib/cache/org-swr-cache";
import { canAccessTeam, canManageTeam } from "@/lib/auth/rbac";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { DatePicker } from "@/components/ui/date-picker";
import { ScrollReveal, SlidingSegmentedControl } from "@/components/motion";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import type { TeamPeriod } from "@/lib/equipe/metrics-service";

const InviteMemberModal = dynamic(
  () => import("@/components/team/invite-member-modal").then((m) => m.InviteMemberModal),
  { ssr: false }
);
const MemberInspectionDrawer = dynamic(
  () =>
    import("@/components/equipe/member-inspection-drawer").then(
      (m) => m.MemberInspectionDrawer
    ),
  { ssr: false }
);

export default function EquipePage() {
  const router = useRouter();
  const { activeOrganizationId, activeRole, allowedModules, loading: authLoading } = useAuthProfile();
  const { maskCurrency } = usePrivacy();

  const [period, setPeriod] = useState<TeamPeriod>("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);

  const hasAccess = Boolean(activeRole) && canAccessTeam(activeRole, allowedModules);
  const canInvite = Boolean(activeRole) && canManageTeam(activeRole, allowedModules);

  useEffect(() => {
    if (!authLoading && activeRole && !canAccessTeam(activeRole, allowedModules)) {
      router.replace("/");
    }
  }, [authLoading, activeRole, allowedModules, router]);

  const loadOverview = useCallback(async () => {
    if (!hasAccess) return;
    const swrKey = `equipe:${period}:${customStart}:${customEnd}`;
    const cached = getOrgSwrCache<any>(activeOrganizationId, swrKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const qs = new URLSearchParams({ period });
      if (period === "custom" && customStart && customEnd) {
        qs.set("start", customStart);
        qs.set("end", customEnd);
      }
      const res = await fetch(`/api/equipe/overview?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        setOrgSwrCache(activeOrganizationId, swrKey, json);
      }
    } catch {}
    setLoading(false);
  }, [hasAccess, activeOrganizationId, period, customStart, customEnd]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (authLoading || !activeRole || !hasAccess) return null;

  const fmtBRL = (cents: number) =>
    maskCurrency(
      (Math.round(cents) / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })
    );

  const handleTransferDecision = async (
    requestId: string,
    decision: "approved" | "rejected"
  ) => {
    await fetch("/api/equipe/transfers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, decision }),
    });
    void loadOverview();
  };

  const handleAuditSale = async (saleId: string, auditStatus: "verified" | "disputed") => {
    await fetch(`/api/equipe/sales/${encodeURIComponent(saleId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auditStatus }),
    });
    void loadOverview();
  };

  const kpis = data?.kpis || {
    totalSalesCents: 0,
    totalClosedCount: 0,
    validAttendancesTotal: 0,
    prospectingsTotal: 0,
    avgConversionPct: 0,
    avgSlaMinutes: 0,
    pendingTransfersCount: 0,
    disputedSalesCount: 0,
  };

  return (
    <div className="space-y-6 pb-12 select-none">
      {/* Header & Filtros */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-2">
        <div>
          <span className="type-mono text-[11px] font-medium uppercase tracking-widest text-[#94a3b8]">
            COMANDO & AUDITORIA ANTI-FRAUDE
          </span>
          <h1 className="type-display text-3xl sm:text-4xl font-semibold text-[#18181b] mt-0.5 flex items-center gap-2.5">
            <Users className="w-7 h-7 text-[#6c63ff]" />
            <span>Equipe</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] mt-1 font-medium">
            Métricas auditadas por dia, semana e mês, exclusividade de carteira e inspeção 360°.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SlidingSegmentedControl
            layoutId="equipe-period-pill"
            value={period}
            onChange={setPeriod}
            options={[
              { id: "today", label: "Hoje" },
              { id: "week", label: "Esta semana" },
              { id: "month", label: "Este mês" },
              { id: "custom", label: "Personalizado" },
            ]}
          />

          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-[152px]">
                <DatePicker
                  value={customStart}
                  onChange={setCustomStart}
                  placeholder="Data inicial"
                />
              </div>
              <div className="w-[152px]">
                <DatePicker
                  value={customEnd}
                  onChange={setCustomEnd}
                  placeholder="Data final"
                />
              </div>
            </div>
          )}

          {canInvite && (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="px-4 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Convidar membro</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs Consolidados */}
      <ScrollReveal>
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="bg-white border border-[#eef0f6] rounded-[20px] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748b]">Vendas da Equipe</span>
              <DollarSign className="w-4 h-4 text-[#16a34a]" />
            </div>
            <div className="mt-2">
              <p className="type-kpi text-2xl sm:text-3xl font-extrabold text-[#18181b]">
                <AnimatedNumber value={kpis.totalSalesCents} />
              </p>
              <p className="text-[11px] font-semibold text-[#16a34a] mt-1 tabular-nums">
                <AnimatedNumber
                  value={kpis.totalClosedCount}
                  format={(v) => `${Math.round(v)} negócio(s) fechado(s)`}
                />
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#eef0f6] rounded-[20px] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748b]">Atendimentos Válidos</span>
              <MessageSquare className="w-4 h-4 text-[#6c63ff]" />
            </div>
            <div className="mt-2">
              <p className="type-kpi text-2xl sm:text-3xl font-extrabold text-[#18181b]">
                <AnimatedNumber
                  value={kpis.validAttendancesTotal}
                  format={(v) => String(Math.round(v))}
                />
              </p>
              <p className="text-[11px] font-semibold text-[#64748b] mt-1 tabular-nums">
                {kpis.prospectingsTotal} prospecções iniciadas (sem resposta)
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#eef0f6] rounded-[20px] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748b]">Conversão & SLA Médio</span>
              <TrendingUp className="w-4 h-4 text-[#6c63ff]" />
            </div>
            <div className="mt-2">
              <p className="type-kpi text-2xl sm:text-3xl font-extrabold text-[#18181b]">
                <AnimatedNumber
                  value={kpis.avgConversionPct}
                  format={(v) => `${Math.round(v)}%`}
                />
              </p>
              <p className="text-[11px] font-semibold text-[#64748b] mt-1 tabular-nums">
                1ª resposta média: {kpis.avgSlaMinutes} min
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#eef0f6] rounded-[20px] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748b]">Auditoria & Transferências</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2">
              <p className="type-kpi text-2xl sm:text-3xl font-extrabold text-[#18181b]">
                <AnimatedNumber
                  value={kpis.pendingTransfersCount + kpis.disputedSalesCount}
                  format={(v) => String(Math.round(v))}
                />
              </p>
              <p className="text-[11px] font-semibold text-[#64748b] mt-1">
                {kpis.pendingTransfersCount} transferência(s) · {kpis.disputedSalesCount} em revisão
              </p>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Solicitações de Transferência Pendentes */}
      {Array.isArray(data?.pendingTransfers) && data.pendingTransfers.length > 0 && (
        <ScrollReveal>
          <section className="bg-amber-50/70 border border-amber-200 rounded-[24px] p-5 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
              Solicitações de Transferência de Carteira Pendentes
            </h2>
            <div className="space-y-2">
              {data.pendingTransfers.map((tr: any) => (
                <div
                  key={tr.id}
                  className="bg-white border border-amber-200/80 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#18181b]">
                      {tr.requesterName} solicitou o contato {tr.contactName}{" "}
                      {tr.contactPhone ? `(${tr.contactPhone})` : ""}
                    </p>
                    <p className="text-[11px] text-[#64748b]">
                      Responsável atual: {tr.fromOwnerName}
                      {tr.reason ? ` · Motivo: ${tr.reason}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleTransferDecision(tr.id, "approved")}
                      className="px-3 py-1.5 rounded-full bg-[#16a34a] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Aprovar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTransferDecision(tr.id, "rejected")}
                      className="px-3 py-1.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Rejeitar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>
      )}

      {/* Rendimento por Membro */}
      <ScrollReveal>
        <section className="bg-white border border-[#eef0f6] rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#18181b]">
              Rendimento por Membro ({data?.periodLabel || "Este mês"})
            </h2>
            {loading && <span className="text-xs text-[#94a3b8]">Atualizando...</span>}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[780px]">
              <thead>
                <tr className="border-b border-[#eef0f6] text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                  <th className="py-2.5 pr-3">Membro</th>
                  <th className="py-2.5 px-3">Atividade Recente</th>
                  <th className="py-2.5 px-3">Carteira Ativa</th>
                  <th className="py-2.5 px-3">Atendimentos</th>
                  <th className="py-2.5 px-3">Vendas Fechadas</th>
                  <th className="py-2.5 px-3">Conversão</th>
                  <th className="py-2.5 pl-3 text-right">Inspeção</th>
                </tr>
              </thead>
              <tbody>
                {(data?.members || []).map((m: any) => (
                  <tr
                    key={m.id}
                    className="border-b border-[#eef0f6]/70 last:border-0 hover:bg-[#f8f9fc]/70 transition-colors"
                  >
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-[#f1effe] text-[#6c63ff] text-[11px] font-extrabold flex items-center justify-center overflow-hidden shrink-0">
                          {m.avatarUrl ? (
                            <img src={m.avatarUrl} alt={m.name} className="w-full h-full object-cover" />
                          ) : (
                            m.name.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <p className="font-bold text-[#18181b]">{m.name}</p>
                          <span className="text-[10px] font-semibold text-[#6c63ff]">
                            {m.roleLabel}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[#475569]">
                      <p className="font-semibold text-[#18181b] truncate max-w-[190px]">
                        {m.recentCardTitle || m.recentActivityLabel}
                      </p>
                      <span className="text-[10.5px] text-[#94a3b8]">
                        Visto em {new Date(m.lastSeenAt).toLocaleDateString("pt-BR")}
                      </span>
                    </td>
                    <td className="py-3 px-3 tabular-nums">
                      <p className="font-bold text-[#18181b]">{m.walletCount} cards</p>
                      <span className="text-[10.5px] text-[#64748b]">
                        {fmtBRL(m.pipelineCents)}
                      </span>
                    </td>
                    <td className="py-3 px-3 tabular-nums">
                      <p className="font-bold text-[#18181b]">{m.validAttendances} válidos</p>
                      <span className="text-[10.5px] text-[#64748b]">
                        {m.prospectings} prospecções
                      </span>
                    </td>
                    <td className="py-3 px-3 tabular-nums">
                      <p className="font-extrabold text-[#16a34a]">{fmtBRL(m.closedRevenueCents)}</p>
                      <span className="text-[10.5px] text-[#64748b]">
                        {m.closedCount} venda(s)
                      </span>
                    </td>
                    <td className="py-3 px-3 font-extrabold text-[#6c63ff] tabular-nums">
                      {m.conversionPct}%
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectUserId(m.userId)}
                        className="px-3.5 py-1.5 rounded-full bg-[#18181b] hover:bg-[#6c63ff] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Inspecionar perfil</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </ScrollReveal>

      {/* Extrato Recente de Vendas Atribuídas */}
      <ScrollReveal>
        <section className="bg-white border border-[#eef0f6] rounded-[24px] p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-extrabold text-[#18181b]">
            Extrato de Vendas Atribuídas (Livro-Razão)
          </h2>

          {(data?.salesExtract || []).length === 0 ? (
            <p className="text-xs text-[#64748b] py-4">
              Nenhuma venda registrada no período selecionado.
            </p>
          ) : (
            <div className="space-y-2">
              {(data?.salesExtract || []).map((sale: any) => (
                <div
                  key={sale.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#18181b] truncate">{sale.clientName}</p>
                    <p className="text-[11px] text-[#64748b]">
                      {new Date(sale.closedAt).toLocaleString("pt-BR")} · WhatsApp: {sale.whatsapp}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-semibold text-[#475569]">
                      Vendedor: <strong className="text-[#18181b]">{sale.seller.name}</strong>
                    </span>
                    <span className="font-extrabold text-sm text-[#16a34a] tabular-nums">
                      {fmtBRL(sale.amountCents)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleAuditSale(
                          sale.id,
                          sale.auditStatus === "disputed" ? "verified" : "disputed"
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold cursor-pointer ${
                        sale.auditStatus === "disputed"
                          ? "bg-red-100 text-red-700"
                          : "bg-[#d8f3e5] text-[#14532d]"
                      }`}
                    >
                      {sale.auditStatus === "disputed" ? "Contestado (Aprovar)" : "Conferida"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>

      <InviteMemberModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInvited={() => void loadOverview()}
      />

      <MemberInspectionDrawer
        userId={inspectUserId}
        teamMembers={(data?.members || []).map((m: any) => ({
          id: m.id,
          userId: m.userId,
          name: m.name,
        }))}
        onClose={() => setInspectUserId(null)}
        onUpdated={() => void loadOverview()}
      />
    </div>
  );
}
