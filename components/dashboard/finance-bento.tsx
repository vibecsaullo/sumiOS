"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Pencil,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";
import { FinancePeriodCalendar, DateRange } from "./finance-period-calendar";
import type { Invoice } from "@/components/financeiro/types";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { formatYmdInTz, getCurrentYmInTz, getTodayYmdInTz, shiftYmdDays } from "@/lib/date/timezone";

export interface FinanceBentoData {
  targetMonth: string;
  financeMode: "month" | "6m";
  closedRevenueCents: number;
  monthReceivedCents?: number;
  closedDelta: { pct: number | null; label: string; isNew: boolean };
  monthlyGoalCents: number;
  openPipelineCents: number;
  weightedForecastCents: number;
  receivablesThisMonthCents: number;
  receivablesCount: number;
  receivablesOverdueCount: number;
  openDealsTop: Array<{
    id: string;
    leadId: string | null;
    title: string;
    clientName: string;
    companyName: string;
    amountCents: number;
  }>;
  recentClosings: Array<{
    id: string;
    name: string;
    subtitle: string;
    amountCents: number;
    href: string;
  }>;
  series: Array<{
    key: string;
    label: string;
    wonCents: number;
    wonCount: number;
    lostCents: number;
    lostCount: number;
  }>;
}

interface FinanceBentoProps {
  data: FinanceBentoData | null;
  loading?: boolean;
  targetYearMonth: string;
  financeMode: "month" | "6m";
  invoices: Invoice[];
  viewYear: number;
  viewMonth: number;
  selectedRange: DateRange | null;
  onChangeRange: (range: DateRange | null) => void;
  onChangeMonth: (ym: string) => void;
  onToggleMode: (mode: "month" | "6m") => void;
  onEditGoal: () => void;
}

function fmtBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function fmtCompactAxis(cents: number): string {
  const val = cents / 100;
  if (val >= 1000) return `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return String(Math.round(val));
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "C"
  );
}

export const FinanceBento: React.FC<FinanceBentoProps> = ({
  data,
  loading,
  targetYearMonth,
  financeMode,
  invoices,
  viewYear,
  viewMonth,
  selectedRange,
  onChangeRange,
  onChangeMonth,
  onToggleMode,
  onEditGoal,
}) => {
  const { hideValues, maskCurrency } = usePrivacy();
  const [showWon, setShowWon] = useState(true);
  const [showLost, setShowLost] = useState(true);
  const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
  const [pipelineQueue, setPipelineQueue] = useState<FinanceBentoData["openDealsTop"]>([]);
  const [pipelineOffsetPx, setPipelineOffsetPx] = useState(0);
  const [pipelinePaused, setPipelinePaused] = useState(false);
  const [barsMounted, setBarsMounted] = useState(false);
  const [staggerDone, setStaggerDone] = useState(false);
  const offsetRef = useRef(0);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setBarsMounted(true));
    const t = setTimeout(() => setStaggerDone(true), 950);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    setPipelineQueue(data?.openDealsTop || []);
    offsetRef.current = 0;
    setPipelineOffsetPx(0);
  }, [data?.openDealsTop]);

  // Esteira contínua fluida (60fps via requestAnimationFrame) sem repetir cards
  useEffect(() => {
    if (pipelinePaused || pipelineQueue.length <= 3) return;
    let rafId = 0;
    let lastTs = performance.now();
    const ROW_STEP_PX = 64; // 56px card + 8px gap
    const SPEED_PX_PER_SEC = 22;

    const tick = (nowTs: number) => {
      const dt = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000));
      lastTs = nowTs;
      offsetRef.current += SPEED_PX_PER_SEC * dt;

      if (offsetRef.current >= ROW_STEP_PX) {
        offsetRef.current -= ROW_STEP_PX;
        setPipelineQueue((prev) => {
          if (prev.length <= 1) return prev;
          const [first, ...rest] = prev;
          return [...rest, first];
        });
      }

      setPipelineOffsetPx(offsetRef.current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [pipelinePaused, pipelineQueue.length]);

  const now = new Date();
  const currentYm = now.toISOString().slice(0, 7);
  const isNextBlocked = targetYearMonth >= currentYm;

  const [yNum, mNum] = targetYearMonth.split("-").map(Number);
  const monthLabel = useMemo(() => {
    const d = new Date(yNum, (mNum || 1) - 1, 1);
    const raw = new Intl.DateTimeFormat("pt-BR", {
      month: "short",
      year: "numeric",
    }).format(d);
    return raw.replace(".", "");
  }, [yNum, mNum]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(yNum, (mNum || 1) - 1 + delta, 1));
    const nextYm = d.toISOString().slice(0, 7);
    if (nextYm > currentYm) return;
    onChangeMonth(nextYm);
  };

  const closedCents = data?.closedRevenueCents ?? 0;
  const serverMonthReceivedCents = data?.monthReceivedCents ?? closedCents;
  const monthReceivedCents = useMemo(() => {
    const isReceivedStatus = (st?: string) =>
      st === "received" || st === "pago" || st === "paid";
    const fromInvoices = (invoices || [])
      .filter((inv) => {
        if ((inv.kind || "income") !== "income" || !isReceivedStatus(inv.status)) return false;
        const raw = inv.receivedAt || inv.dueDate || "";
        const ymd = raw.length > 10 ? formatYmdInTz(raw) : raw.slice(0, 10);
        if (selectedRange) {
          return ymd >= selectedRange.start && ymd <= selectedRange.end;
        }
        return ymd.slice(0, 7) === targetYearMonth;
      })
      .reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0);

    if (selectedRange) return fromInvoices;
    return Math.max(fromInvoices, serverMonthReceivedCents, closedCents);
  }, [invoices, targetYearMonth, selectedRange, closedCents, serverMonthReceivedCents]);
  const goalCents = data?.monthlyGoalCents ?? 0;
  const goalPct = goalCents > 0 ? Math.round((monthReceivedCents / goalCents) * 100) : 0;
  const goalBarPct = Math.max(4, Math.min(100, goalPct));

  const series = useMemo(() => {
    // Se houver lançamentos no Financeiro (invoices), calcula entrada (recebidos) e saída (despesas) reais
    if (invoices && invoices.length > 0) {
      const getInvDate = (inv: Invoice): string => {
        const raw =
          inv.status === "received" && inv.receivedAt
            ? inv.receivedAt
            : inv.dueDate || "";
        return raw.length > 10 ? formatYmdInTz(raw) : raw.slice(0, 10);
      };
      const isPaidOrReceived = (inv: Invoice) =>
        inv.status === "received" || (inv.status as string) === "pago" || (inv.status as string) === "paid";

      if (financeMode === "6m") {
        const buckets: FinanceBentoData["series"] = [];
        for (let i = 5; i >= 0; i -= 1) {
          const dt = new Date(Date.UTC(yNum, (mNum || 1) - 1 - i, 1));
          const ym = dt.toISOString().slice(0, 7);
          const mLabel = `${String(dt.getUTCMonth() + 1).padStart(2, "0")}/${String(dt.getUTCFullYear()).slice(-2)}`;
          const inItems = invoices.filter((inv) => {
            const d = getInvDate(inv);
            const inRange = selectedRange
              ? d >= selectedRange.start && d <= selectedRange.end && d.startsWith(ym)
              : d.startsWith(ym);
            return (inv.kind || "income") === "income" && isPaidOrReceived(inv) && inRange;
          });
          const outItems = invoices.filter((inv) => {
            const d = getInvDate(inv);
            const inRange = selectedRange
              ? d >= selectedRange.start && d <= selectedRange.end && d.startsWith(ym)
              : d.startsWith(ym);
            return inv.kind === "expense" && isPaidOrReceived(inv) && inRange;
          });
          buckets.push({
            key: ym,
            label: mLabel,
            wonCents: inItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
            wonCount: inItems.length,
            lostCents: outItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
            lostCount: outItems.length,
          });
        }
        return buckets;
      }

      if (selectedRange) {
        const startMs = new Date(`${selectedRange.start}T12:00:00Z`).getTime();
        const endMs = new Date(`${selectedRange.end}T12:00:00Z`).getTime();
        const diffDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
        const dailyBuckets: FinanceBentoData["series"] = [];

        if (diffDays <= 6) {
          for (let i = 0; i < diffDays; i += 1) {
            const dStr = shiftYmdDays(selectedRange.start, i);
            const [, dm, dd] = dStr.split("-");
            const label = `${dd}/${dm}`;
            const inItems = invoices.filter(
              (inv) => (inv.kind || "income") === "income" && isPaidOrReceived(inv) && getInvDate(inv) === dStr
            );
            const outItems = invoices.filter(
              (inv) => inv.kind === "expense" && isPaidOrReceived(inv) && getInvDate(inv) === dStr
            );
            dailyBuckets.push({
              key: dStr,
              label,
              wonCents: inItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
              wonCount: inItems.length,
              lostCents: outItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
              lostCount: outItems.length,
            });
          }
        } else {
          const bucketCount = 6;
          for (let bIdx = 0; bIdx < bucketCount; bIdx += 1) {
            const offsetStart = Math.floor((bIdx * diffDays) / bucketCount);
            const offsetEnd = Math.floor(((bIdx + 1) * diffDays) / bucketCount) - 1;
            const bStart = shiftYmdDays(selectedRange.start, offsetStart);
            const bEnd = shiftYmdDays(selectedRange.start, Math.max(offsetStart, offsetEnd));
            const [, sm, sd] = bStart.split("-");
            const [, em, ed] = bEnd.split("-");
            const label = bStart === bEnd ? `${ed}/${em}` : `${sd}-${ed}/${em}`;
            const inItems = invoices.filter((inv) => {
              const d = getInvDate(inv);
              return (inv.kind || "income") === "income" && isPaidOrReceived(inv) && d >= bStart && d <= bEnd;
            });
            const outItems = invoices.filter((inv) => {
              const d = getInvDate(inv);
              return inv.kind === "expense" && isPaidOrReceived(inv) && d >= bStart && d <= bEnd;
            });
            dailyBuckets.push({
              key: `${bStart}_${bEnd}`,
              label,
              wonCents: inItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
              wonCount: inItems.length,
              lostCents: outItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
              lostCount: outItems.length,
            });
          }
        }
        return dailyBuckets;
      }

      const todayYmd = getTodayYmdInTz();
      const currentYm = todayYmd.slice(0, 7);

      if (targetYearMonth === currentYm) {
        const serverByKey = new Map((data?.series || []).map((b) => [b.key, b]));
        const dailyBuckets: FinanceBentoData["series"] = [];
        for (let offset = 5; offset >= 0; offset -= 1) {
          const dStr = shiftYmdDays(todayYmd, -offset);
          const [, dm, dd] = dStr.split("-");
          const label = `${dd}/${dm}`;
          const inItems = invoices.filter(
            (inv) => (inv.kind || "income") === "income" && isPaidOrReceived(inv) && getInvDate(inv) === dStr
          );
          const outItems = invoices.filter(
            (inv) => inv.kind === "expense" && isPaidOrReceived(inv) && getInvDate(inv) === dStr
          );
          const localWonCents = inItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0);
          const serverBucket = serverByKey.get(dStr);
          dailyBuckets.push({
            key: dStr,
            label,
            wonCents: Math.max(localWonCents, serverBucket?.wonCents ?? 0),
            wonCount: Math.max(inItems.length, serverBucket?.wonCount ?? 0),
            lostCents: outItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
            lostCount: outItems.length,
          });
        }
        return dailyBuckets;
      }

      const daysInMonth = new Date(Date.UTC(yNum, mNum || 1, 0)).getUTCDate();
      const ranges = [
        [1, 5],
        [6, 10],
        [11, 15],
        [16, 20],
        [21, 25],
        [26, daysInMonth],
      ];
      return ranges.map(([startD, endD]) => {
        const startStr = `${targetYearMonth}-${String(startD).padStart(2, "0")}`;
        const endStr = `${targetYearMonth}-${String(endD).padStart(2, "0")}`;
        const label = `${String(endD).padStart(2, "0")}/${String(mNum || 1).padStart(2, "0")}`;
        const inItems = invoices.filter((inv) => {
          const d = getInvDate(inv);
          const inRange = d >= startStr && d <= endStr;
          return (inv.kind || "income") === "income" && isPaidOrReceived(inv) && inRange;
        });
        const outItems = invoices.filter((inv) => {
          const d = getInvDate(inv);
          const inRange = d >= startStr && d <= endStr;
          return inv.kind === "expense" && isPaidOrReceived(inv) && inRange;
        });
        return {
          key: startStr,
          label,
          wonCents: inItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
          wonCount: inItems.length,
          lostCents: outItems.reduce((s, inv) => s + Math.round((Number(inv.amount) || 0) * 100), 0),
          lostCount: outItems.length,
        };
      });
    }
    return data?.series || [];
  }, [invoices, financeMode, targetYearMonth, yNum, mNum, selectedRange, data?.series]);

  const totalSeriesWonCents = series.reduce((s, b) => s + b.wonCents, 0);
  const bigChartValueCents =
    financeMode === "month" ? monthReceivedCents : totalSeriesWonCents;

  // A receber ligado diretamente à área "A receber" do Financeiro
  const localFinanceReceivables = useMemo(() => {
    const todayStr = getTodayYmdInTz();
    const openIncomes = (invoices || []).filter(
      (inv) => (inv.kind || "income") === "income" && inv.status !== "received"
    );
    const totalCents = openIncomes.reduce(
      (s, inv) => s + Math.round((Number(inv.amount) || 0) * 100),
      0
    );
    const overdueCount = openIncomes.filter(
      (inv) => inv.status === "overdue" || Boolean(inv.dueDate && inv.dueDate < todayStr)
    ).length;
    return { totalCents, count: openIncomes.length, overdueCount };
  }, [invoices]);

  const effectiveReceivablesCents =
    invoices && invoices.length > 0
      ? localFinanceReceivables.totalCents
      : data?.receivablesThisMonthCents ?? 0;
  const effectiveReceivablesCount =
    invoices && invoices.length > 0
      ? localFinanceReceivables.count
      : data?.receivablesCount ?? 0;
  const effectiveReceivablesOverdue =
    invoices && invoices.length > 0
      ? localFinanceReceivables.overdueCount
      : data?.receivablesOverdueCount ?? 0;

  // Escala Y estritamente linear recalculada conforme séries ativas
  const maxCents = useMemo(() => {
    let m = 0;
    for (const b of series) {
      if (showWon && b.wonCents > m) m = b.wonCents;
      if (showLost && b.lostCents > m) m = b.lostCents;
    }
    return Math.max(10000, m); // mínimo R$ 100 para escala limpa
  }, [series, showWon, showLost]);

  const yTicks = [maxCents, Math.round(maxCents * 0.75), Math.round(maxCents * 0.5), Math.round(maxCents * 0.25), 0];

  if (loading && !data) {
    return (
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 h-[340px] rounded-[28px] bg-white border border-[#eef0f6] animate-pulse" />
        <div className="xl:col-span-6 h-[340px] rounded-[28px] bg-white border border-[#eef0f6] animate-pulse" />
      </section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
    >
      {/* METADE ESQUERDA (50%): Linha 1 (Meta + Fechados/A receber + Previsão) + Linha 2 (Pipeline aberto + Período quadrado) */}
      <div className="xl:col-span-6 flex flex-col gap-3.5">
        {/* Linha 1: 3 Colunas */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
          {/* Col 1: Meta do mês */}
          <div
            className="sm:col-span-4 rounded-[26px] p-4 sm:p-5 border border-[#eef0f6] flex items-stretch justify-between gap-3 min-h-[168px]"
            style={{
              background:
                "radial-gradient(circle at 12% 10%, #7b73ff 0%, #bcb7ff 38%, #f5f4ff 72%, #ffffff 100%)",
            }}
          >
            <div className="flex flex-col justify-between min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-[#18181b]">Meta do mês</span>
                <button
                  type="button"
                  onClick={onEditGoal}
                  title="Editar meta deste mês"
                  className="w-6 h-6 rounded-full bg-white/70 hover:bg-white text-[#635bff] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>
              <p className="type-kpi text-lg sm:text-xl text-[#18181b] truncate">
                <AnimatedNumber value={goalCents} />
              </p>
            </div>

            <div className="relative w-9 rounded-full bg-gradient-to-b from-[#8b84ff]/80 to-[#d4d0ff]/60 flex flex-col items-center justify-between pt-2.5 pb-0 overflow-hidden shrink-0">
              <span className="type-mono text-[10.5px] font-medium text-white z-10">
                <AnimatedNumber
                  value={goalCents > 0 ? goalPct : 0}
                  format={(v) => `${Math.round(v)}%`}
                />
              </span>
              <div
                className="w-full rounded-full bg-[#635bff] transition-[height] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ height: barsMounted ? `${Math.max(18, goalBarPct)}%` : "0%" }}
              />
            </div>
          </div>

          {/* Col 2: Fechados + A receber empilhados */}
          <div className="sm:col-span-4 flex flex-col gap-3.5">
            <Link
              href="/leads?status=won"
              className="rounded-[20px] p-3.5 bg-white border border-[#eef0f6] hover:border-[#6c63ff]/30 flex flex-col justify-between flex-1 transition-colors"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="type-card-title text-xs text-[#64748b]">Fechados</span>
                <span className="type-mono px-2 py-0.5 rounded-full bg-[#d8f3e5] text-[#14532d] text-[10px] font-medium shrink-0">
                  {data?.closedDelta?.label || "—"}
                </span>
              </div>
              <p className="type-kpi text-base sm:text-lg text-[#18181b] mt-1 truncate">
                <AnimatedNumber value={closedCents} />
              </p>
            </Link>

            <Link
              href="/financeiro"
              className="rounded-[20px] p-3.5 bg-white border border-[#eef0f6] hover:border-[#6c63ff]/30 flex flex-col justify-between flex-1 transition-colors"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="type-card-title text-xs text-[#64748b]">A receber</span>
                <span
                  className={`type-mono px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                    effectiveReceivablesOverdue > 0
                      ? "bg-[#ffdcd5] text-[#991b1b]"
                      : "bg-[#f4f5f9] text-[#475569]"
                  }`}
                >
                  {effectiveReceivablesOverdue > 0
                    ? `${effectiveReceivablesOverdue} atrasada(s)`
                    : `${effectiveReceivablesCount} parcela(s)`}
                </span>
              </div>
              <p className="type-kpi text-base sm:text-lg text-[#18181b] mt-1 truncate">
                <AnimatedNumber value={effectiveReceivablesCents} />
              </p>
            </Link>
          </div>

          {/* Col 3: Previsão */}
          <div className="sm:col-span-4 rounded-[22px] p-4 bg-white border border-[#eef0f6] flex flex-col justify-between">
            <div>
              <span className="type-card-title text-xs text-[#64748b] block">Previsão</span>
              <p className="type-kpi text-lg sm:text-xl text-[#18181b] mt-1 truncate">
                <AnimatedNumber value={data?.weightedForecastCents ?? 0} />
              </p>
            </div>
            <p className="text-[10.5px] text-[#94a3b8] font-medium mt-2">
              Ponderado pelo funil
            </p>
          </div>
        </div>

        {/* Linha 2: Pipeline aberto (com loop animado sem repetição) + Período (quadrado) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch flex-1">
          {/* Pipeline aberto */}
          <div
            onMouseEnter={() => setPipelinePaused(true)}
            onMouseLeave={() => setPipelinePaused(false)}
            className="md:col-span-7 relative rounded-[24px] p-4 bg-white border border-[#eef0f6] flex flex-col justify-between overflow-hidden"
          >
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-extrabold text-[#18181b]">Pipeline aberto</h3>
                {pipelineQueue.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#f4f5f9] text-[#64748b] text-[10px] font-bold">
                    {pipelineQueue.length}
                  </span>
                )}
              </div>
              <Link
                href="/leads"
                className="text-[11px] font-bold text-[#64748b] hover:text-[#6c63ff]"
              >
                ver tudo
              </Link>
            </div>

            {pipelineQueue.length === 0 ? (
              <p className="text-xs text-[#94a3b8] py-8 text-center">
                Sem negócios abertos.
              </p>
            ) : (
              <div className="relative h-[196px] overflow-hidden">
                <div
                  className="space-y-2 will-change-transform"
                  style={{ transform: `translate3d(0, -${pipelineOffsetPx}px, 0)` }}
                >
                  {pipelineQueue.slice(0, 5).map((d) => (
                    <div key={d.id} className="flex items-stretch gap-2 h-[56px]">
                      <div className="flex items-center justify-between gap-2 bg-[#f4f5f9] rounded-2xl px-3 py-1.5 flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 h-7 rounded-full ring-2 ring-[#22c55e] bg-[#18181b] text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                            {initialsOf(d.clientName)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#18181b] truncate">
                              {d.clientName}
                            </p>
                            <p className="text-[10.5px] text-[#64748b] truncate">
                              {d.companyName}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[#10b981] tabular-nums shrink-0">
                          {maskCurrency(fmtBRL(d.amountCents))}
                        </span>
                      </div>
                      <Link
                        href={d.leadId ? `/leads?leadId=${d.leadId}` : "/leads"}
                        className="px-3 rounded-2xl bg-[#18181b] hover:bg-[#635bff] text-white text-[10.5px] font-semibold flex items-center justify-center transition-colors whitespace-nowrap shrink-0"
                      >
                        abrir ficha
                      </Link>
                    </div>
                  ))}
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-white to-transparent" />
              </div>
            )}
          </div>

          {/* Período (Calendário quadrado) */}
          <div className="md:col-span-5 rounded-[24px] border border-[#eef0f6] bg-white overflow-hidden flex items-stretch justify-center">
            <div className="w-full aspect-square max-w-[300px] md:max-w-none">
              <FinancePeriodCalendar
                invoices={invoices}
                viewYear={viewYear}
                viewMonth={viewMonth}
                onChangeMonth={(y, m) => {
                  onChangeMonth(`${y}-${String(m + 1).padStart(2, "0")}`);
                }}
                selectedRange={selectedRange}
                onChangeRange={onChangeRange}
              />
            </div>
          </div>
        </div>
      </div>

      {/* METADE DIREITA (50%): Resumo do mês (Barras listradas + Eixo linear + Legenda clicável) */}
      <div className="xl:col-span-6 rounded-[28px] bg-white border border-[#eef0f6] p-5 sm:p-6 flex flex-col justify-between">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="type-card-title text-xs text-[#64748b]">
              {financeMode === "6m" ? "Resumo (últimos 6 meses)" : "Resumo do mês"}
            </span>
            <p className="type-kpi text-2xl sm:text-3xl text-[#18181b] mt-0.5">
              <AnimatedNumber value={bigChartValueCents} />
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Seletor < Mês / Ano > com trava de mês futuro */}
            <div className="inline-flex items-center gap-1 bg-[#f4f5f9] border border-[#eef0f6] rounded-full p-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mês anterior"
                className="w-6 h-6 rounded-full hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-bold text-[#18181b] px-1.5 capitalize">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                disabled={isNextBlocked}
                aria-label="Próximo mês"
                className="w-6 h-6 rounded-full hover:bg-white text-[#475569] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onToggleMode(financeMode === "6m" ? "month" : "6m")}
              className={`px-3 py-1.5 rounded-full border text-[11px] font-bold cursor-pointer transition-colors ${
                financeMode === "6m"
                  ? "bg-[#18181b] text-white border-[#18181b]"
                  : "bg-white text-[#475569] border-[#eef0f6] hover:bg-[#f4f5f9]"
              }`}
            >
              6 meses
            </button>

            <Link
              href="/financeiro"
              title="Abrir Financeiro"
              className="w-8 h-8 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-[#18181b] text-[#475569] hover:text-white flex items-center justify-center transition-colors"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Legenda clicável empilhada à direita */}
        <div className="flex flex-col items-end gap-1 mt-2 mb-3">
          <button
            type="button"
            onClick={() => setShowLost((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition-opacity ${
              showLost ? "opacity-100 text-[#18181b]" : "opacity-40 text-[#64748b]"
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
            <span>saída</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWon((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition-opacity ${
              showWon ? "opacity-100 text-[#18181b]" : "opacity-40 text-[#64748b]"
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#635bff]" />
            <span>entrada</span>
          </button>
        </div>

        {/* Gráfico de barras listradas verticais com eixo Y estritamente linear */}
        <div className="relative flex gap-3 h-[180px] items-start">
          {/* Eixo Y linear */}
          <div
            className={`type-mono flex flex-col justify-between h-[152px] text-[10px] font-medium text-[#94a3b8] shrink-0 text-right w-9 transition-[filter] duration-200 ${
              hideValues ? "blur-[5px] select-none" : ""
            }`}
          >
            {yTicks.map((tick, idx) => (
              <span key={idx}>{fmtCompactAxis(tick)}</span>
            ))}
          </div>

          {/* Plot area com altura explícita em px para não colapsar */}
          <div className="relative flex-1 h-[180px]">
            {/* Linhas de grade horizontais */}
            <div className="absolute inset-x-0 top-0 h-[152px] flex flex-col justify-between pointer-events-none">
              {yTicks.map((_, idx) => (
                <div key={idx} className="w-full border-t border-[#eef0f6]" />
              ))}
            </div>

            <div
              className="relative z-10 grid gap-2 sm:gap-3 items-end h-[152px]"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, series.length)}, minmax(0, 1fr))` }}
            >
              {series.map((b, idx) => {
                const wonH = showWon ? Math.round((b.wonCents / maxCents) * 100) : 0;
                const lostH = showLost ? Math.round((b.lostCents / maxCents) * 100) : 0;
                return (
                  <div
                    key={b.key}
                    onMouseEnter={() => setHoveredBucket(idx)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    className="relative h-[152px] flex items-end justify-center gap-1.5 group cursor-pointer"
                  >
                    {hoveredBucket === idx && (
                      <div className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 bg-[#18181b] text-white rounded-xl px-2.5 py-1.5 text-[10px] font-semibold whitespace-nowrap pointer-events-none">
                        <p className="font-extrabold">{b.label}</p>
                        {showWon && (
                          <p className="text-[#a5b4fc]">
                            Entrada: {maskCurrency(fmtBRL(b.wonCents))} ({b.wonCount})
                          </p>
                        )}
                        {showLost && (
                          <p className="text-[#fca5a5]">
                            Saída: {maskCurrency(fmtBRL(b.lostCents))} ({b.lostCount})
                          </p>
                        )}
                      </div>
                    )}

                    <div
                      className="relative w-4 sm:w-6 overflow-hidden transition-[height] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{
                        height: barsMounted && showWon ? `${Math.max(wonH, b.wonCents > 0 ? 8 : 0)}%` : "0%",
                        transitionDelay: staggerDone ? "0ms" : `${idx * 30}ms`,
                      }}
                    >
                      {showWon && b.wonCents > 0 && (
                        <span className="absolute top-0 inset-x-0 h-[3px] rounded-full bg-[#635bff]" />
                      )}
                      <div
                        className="w-full h-[152px]"
                        style={{
                          backgroundImage:
                            "repeating-linear-gradient(90deg, #635bff 0px, #635bff 2px, transparent 2px, transparent 4px)",
                          WebkitMaskImage:
                            "linear-gradient(to bottom, rgba(0,0,0,0.95) 20%, rgba(0,0,0,0) 100%)",
                          maskImage:
                            "linear-gradient(to bottom, rgba(0,0,0,0.95) 20%, rgba(0,0,0,0) 100%)",
                        }}
                      />
                    </div>
                    <div
                      className="relative w-4 sm:w-6 overflow-hidden transition-[height] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{
                        height: barsMounted && showLost ? `${Math.max(lostH, b.lostCents > 0 ? 8 : 0)}%` : "0%",
                        transitionDelay: staggerDone ? "0ms" : `${idx * 30 + 20}ms`,
                      }}
                    >
                      {showLost && b.lostCents > 0 && (
                        <span className="absolute top-0 inset-x-0 h-[3px] rounded-full bg-[#ef4444]" />
                      )}
                      <div
                        className="w-full h-[152px]"
                        style={{
                          backgroundImage:
                            "repeating-linear-gradient(90deg, #ef4444 0px, #ef4444 2px, transparent 2px, transparent 4px)",
                          WebkitMaskImage:
                            "linear-gradient(to bottom, rgba(0,0,0,0.95) 20%, rgba(0,0,0,0) 100%)",
                          maskImage:
                            "linear-gradient(to bottom, rgba(0,0,0,0.95) 20%, rgba(0,0,0,0) 100%)",
                        }}
                      />
                    </div>

                    <span className="type-mono absolute -bottom-6 text-[10px] font-medium text-[#94a3b8]">
                      {b.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
};
