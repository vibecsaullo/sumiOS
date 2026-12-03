"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import type { Lead, Column } from "@/components/leads/types";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { useScrollRevealReady } from "@/components/motion";
import { usePrivacy } from "@/components/privacy/privacy-provider";

export interface FunnelStageMetric {
  id: string;
  title: string;
  color: string;
  count: number;
  amountCents: number;
  sharePct: number;
}

export interface AcquisitionPoint {
  key: string;
  label: string;
  count: number;
  prevCount: number;
  topChannel: string;
}

interface LeadsPerformanceChartProps {
  columns: Column[];
  leads: Lead[];
  serverStages?: FunnelStageMetric[];
  acquisitionSeries?: AcquisitionPoint[];
  newLeadsDelta?: { pct: number | null; label: string; isNew: boolean };
  totalInPeriod?: number;
}

const EASE_EXPO = [0.16, 1, 0.3, 1] as const;

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function fmtBRL(cents: number): string {
  return (Math.round(cents) / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

export const LeadsPerformanceChart: React.FC<LeadsPerformanceChartProps> = ({
  columns,
  leads,
  serverStages,
  acquisitionSeries,
  newLeadsDelta,
  totalInPeriod,
}) => {
  const router = useRouter();
  const { maskCurrency } = usePrivacy();
  const [hoveredStageId, setHoveredStageId] = useState<string | null>(null);
  const [hoveredAcqIdx, setHoveredAcqIdx] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const isScrollReady = useScrollRevealReady();

  useEffect(() => {
    if (!isScrollReady) return;
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, [isScrollReady]);

  const sortedCols = useMemo(
    () => [...columns].sort((a, b) => a.order - b.order),
    [columns]
  );

  // 1. Etapas sincronizadas
  const stages: FunnelStageMetric[] = useMemo(() => {
    if (serverStages && serverStages.length > 0) return serverStages;
    const total = leads.length;
    return sortedCols.map((col) => {
      const stageLeads = leads.filter((l) => l.columnId === col.id);
      return {
        id: col.id,
        title: col.title,
        color: col.dotColor || "#6c63ff",
        count: stageLeads.length,
        amountCents: stageLeads.reduce(
          (s, l) => s + Math.round(Number(l.value || 0) * 100),
          0
        ),
        sharePct: total > 0 ? Math.round((stageLeads.length / total) * 100) : 0,
      };
    });
  }, [serverStages, sortedCols, leads]);

  const totalLeads =
    typeof totalInPeriod === "number"
      ? totalInPeriod
      : stages.reduce((s, st) => s + st.count, 0);
  const totalFunnelCents = stages.reduce((s, st) => s + st.amountCents, 0);

  // 2. Série de Entrada de Leads (Linha/Área)
  const acqPoints: AcquisitionPoint[] = useMemo(() => {
    if (acquisitionSeries && acquisitionSeries.length > 0) return acquisitionSeries;
    return stages.map((st) => ({
      key: st.id,
      label: st.title.slice(0, 8),
      count: st.count,
      prevCount: 0,
      topChannel: "—",
    }));
  }, [acquisitionSeries, stages]);

  const width = 460;
  const height = 195;
  const padLeft = 18;
  const padRight = 32;
  const padTop = 22;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const maxAcq = useMemo(() => {
    let m = 1;
    for (const p of acqPoints) {
      if (p.count > m) m = p.count;
      if (p.prevCount > m) m = p.prevCount;
    }
    return m;
  }, [acqPoints]);

  const { curCoords, curPath, prevPath, areaPath } = useMemo(() => {
    const stepX = acqPoints.length > 1 ? plotW / (acqPoints.length - 1) : 0;
    const cCoords = acqPoints.map((p, idx) => {
      const x = acqPoints.length > 1 ? padLeft + idx * stepX : padLeft + plotW / 2;
      const y = baselineY - (p.count / maxAcq) * (plotH * 0.85);
      return { x, y, point: p };
    });
    const pCoords = acqPoints.map((p, idx) => {
      const x = acqPoints.length > 1 ? padLeft + idx * stepX : padLeft + plotW / 2;
      const y = baselineY - (p.prevCount / maxAcq) * (plotH * 0.85);
      return { x, y };
    });

    const cPath = buildSmoothPath(cCoords.map((c) => ({ x: c.x, y: c.y })));
    const pPath = buildSmoothPath(pCoords);
    let aPath = "";
    if (cCoords.length > 0) {
      const first = cCoords[0];
      const last = cCoords[cCoords.length - 1];
      aPath = `${cPath} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
    }
    return {
      curCoords: cCoords,
      curPath: cPath,
      prevPath: pPath,
      areaPath: aPath,
    };
  }, [acqPoints, maxAcq, plotW, plotH, baselineY]);

  const labelStride = Math.max(1, Math.ceil(acqPoints.length / 6));

  // 3. Geometria da Rosca (Donut)
  const donutSize = 186;
  const donutRadius = 66;
  const donutStroke = 24;
  const circumference = 2 * Math.PI * donutRadius;

  const donutSegments = useMemo(() => {
    const nonZero = stages.filter((s) => s.count > 0);
    if (nonZero.length === 0 || totalLeads === 0) return [];
    let offset = 0;
    return nonZero.map((st) => {
      const fraction = st.count / totalLeads;
      const dashLen = Math.max(2, fraction * circumference);
      const seg = {
        ...st,
        dashLen,
        dashArray: `${dashLen} ${circumference}`,
        dashOffset: -offset,
      };
      offset += fraction * circumference;
      return seg;
    });
  }, [stages, totalLeads, circumference]);

  const activeHoveredStage = hoveredStageId
    ? stages.find((s) => s.id === hoveredStageId) || null
    : null;

  return (
    <div className="space-y-4">
      {/* Legenda Horizontal das Etapas (contadores bidirecionais + hover sincronizado) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {stages.map((st) => {
          const isSelected = hoveredStageId === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onMouseEnter={() => setHoveredStageId(st.id)}
              onMouseLeave={() => setHoveredStageId(null)}
              onClick={() => router.push(`/leads?stage=${encodeURIComponent(st.id)}`)}
              className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition-all cursor-pointer ${
                hoveredStageId && !isSelected
                  ? "opacity-45 text-[#64748b]"
                  : isSelected
                  ? "text-[#18181b] scale-[1.03]"
                  : "text-[#64748b] hover:text-[#18181b]"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: st.color }}
              />
              <span>{st.title}</span>
              <AnimatedNumber
                value={st.count}
                format={(v) => String(Math.round(v))}
                duration={0.65}
                className="text-[10.5px] font-bold text-[#94a3b8]"
              />
            </button>
          );
        })}
      </div>

      {/* GRID 50% / 50%: Linha/Área à esquerda + Rosca (Donut) à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center pt-1">
        {/* 1. Esquerda: Entrada de Leads (Linha / Área Suave) */}
        <div className="rounded-2xl bg-[#f8f9fc]/70 border border-[#eef0f6] p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-xs font-extrabold text-[#18181b]">Entrada de leads</h3>
              <p className="text-[10.5px] text-[#64748b]">
                Ritmo de chegada vs. período anterior
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${
                newLeadsDelta?.isNew
                  ? "bg-[#f1effe] text-[#6c63ff]"
                  : (newLeadsDelta?.pct ?? 0) > 0
                  ? "bg-[#d8f3e5] text-[#14532d]"
                  : (newLeadsDelta?.pct ?? 0) < 0
                  ? "bg-[#ffdcd5] text-[#991b1b]"
                  : "bg-white text-[#64748b]"
              }`}
            >
              {newLeadsDelta?.label || "—"}
            </span>
          </div>

          <motion.div
            className="relative w-full"
            initial={{ clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: isScrollReady ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)" }}
            transition={{ duration: 0.75, ease: EASE_EXPO }}
          >
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-[195px] overflow-visible"
              role="img"
              aria-label="Ritmo de entrada de leads"
            >
              <defs>
                <linearGradient id="acqAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6c63ff" stopOpacity="0.26" />
                  <stop offset="100%" stopColor="#6c63ff" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {[0, 0.5, 1].map((ratio) => {
                const y = baselineY - ratio * (plotH * 0.85);
                const val = Math.round(ratio * maxAcq);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={padLeft + plotW}
                      y2={y}
                      stroke="#eef0f6"
                      strokeDasharray="3 4"
                      strokeWidth={1}
                    />
                    <text
                      x={padLeft + plotW + 8}
                      y={y + 3}
                      fontSize="9.5"
                      fontWeight="600"
                      fill="#94a3b8"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {prevPath && (
                <motion.path
                  d={prevPath}
                  animate={{ d: prevPath }}
                  transition={{ duration: 0.45, ease: EASE_EXPO }}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                />
              )}

              {areaPath && (
                <motion.path
                  d={areaPath}
                  animate={{ d: areaPath, opacity: mounted ? 1 : 0 }}
                  transition={{ duration: 0.55, ease: EASE_EXPO }}
                  fill="url(#acqAreaGrad)"
                />
              )}

              {curPath && (
                <motion.path
                  d={curPath}
                  animate={{ d: curPath }}
                  transition={{ duration: 0.5, ease: EASE_EXPO }}
                  fill="none"
                  stroke="#6c63ff"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              )}

              {curCoords.map((c, idx) => {
                const isActive = hoveredAcqIdx === idx;
                const showLabel = idx % labelStride === 0 || idx === curCoords.length - 1;
                return (
                  <g
                    key={c.point.key}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredAcqIdx(idx)}
                    onMouseLeave={() => setHoveredAcqIdx(null)}
                  >
                    <rect
                      x={c.x - 14}
                      y={padTop}
                      width={28}
                      height={plotH + 20}
                      fill="transparent"
                    />
                    {isActive && (
                      <line
                        x1={c.x}
                        y1={padTop}
                        x2={c.x}
                        y2={baselineY}
                        stroke="#6c63ff"
                        strokeDasharray="3 3"
                        strokeOpacity={0.5}
                      />
                    )}
                    <motion.circle
                      initial={{ scale: 0, cx: c.x, cy: c.y }}
                      animate={{
                        scale: 1,
                        cx: c.x,
                        cy: c.y,
                        r: isActive ? 5 : 3,
                      }}
                      transition={{
                        duration: 0.45,
                        delay: mounted ? 0 : Math.min(idx, 10) * 0.03,
                        ease: EASE_EXPO,
                      }}
                      fill={isActive ? "#6c63ff" : "#ffffff"}
                      stroke="#6c63ff"
                      strokeWidth={2}
                      style={{ transformOrigin: `${c.x}px ${c.y}px` }}
                    />
                    {showLabel && (
                      <text
                        x={c.x}
                        y={baselineY + 18}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight={isActive ? "700" : "600"}
                        fill={isActive ? "#18181b" : "#94a3b8"}
                      >
                        {c.point.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {hoveredAcqIdx !== null && acqPoints[hoveredAcqIdx] && (
              <div className="mt-1 px-3 py-1.5 rounded-xl bg-[#18181b] text-white text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2">
                <span>
                  {acqPoints[hoveredAcqIdx].label}:{" "}
                  <strong>{acqPoints[hoveredAcqIdx].count} lead(s)</strong>
                  {acqPoints[hoveredAcqIdx].prevCount > 0
                    ? ` (ant.: ${acqPoints[hoveredAcqIdx].prevCount})`
                    : ""}
                </span>
                <span className="text-white/75">
                  Canal principal: {acqPoints[hoveredAcqIdx].topChannel}
                </span>
              </div>
            )}
          </motion.div>
        </div>

        {/* 2. Direita: Distribuição do Funil (Rosca / Donut + Lista Lateral) */}
        <div className="rounded-2xl bg-[#f8f9fc]/70 border border-[#eef0f6] p-4 flex flex-col justify-between min-h-[245px]">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-xs font-extrabold text-[#18181b]">
                Distribuição do funil
              </h3>
              <p className="text-[10.5px] text-[#64748b]">
                Proporção e valor acumulado por etapa
              </p>
            </div>
            <AnimatedNumber
              value={totalFunnelCents}
              format={fmtBRL}
              duration={0.75}
              className="text-xs font-extrabold text-[#18181b]"
            />
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-5 flex-1 py-1">
            {/* SVG Rosca com varredura radial e escala sincronizada */}
            <div className="relative shrink-0" style={{ width: donutSize, height: donutSize }}>
              <svg
                width={donutSize}
                height={donutSize}
                viewBox={`0 0 ${donutSize} ${donutSize}`}
                className="-rotate-90 overflow-visible"
              >
                <circle
                  cx={donutSize / 2}
                  cy={donutSize / 2}
                  r={donutRadius}
                  fill="none"
                  stroke="#eef0f6"
                  strokeWidth={donutStroke}
                />
                {donutSegments.map((seg) => {
                  const isActive = hoveredStageId === seg.id;
                  return (
                    <motion.circle
                      key={seg.id}
                      cx={donutSize / 2}
                      cy={donutSize / 2}
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isActive ? donutStroke + 4 : donutStroke}
                      initial={{
                        strokeDasharray: `0 ${circumference}`,
                        strokeDashoffset: 0,
                      }}
                      animate={{
                        strokeDasharray: mounted ? seg.dashArray : `0 ${circumference}`,
                        strokeDashoffset: seg.dashOffset,
                        opacity: hoveredStageId && !isActive ? 0.35 : 1,
                        scale: isActive ? 1.03 : 1,
                      }}
                      transition={{ duration: 0.75, ease: EASE_EXPO }}
                      className="cursor-pointer"
                      style={{ transformOrigin: "50% 50%" }}
                      onMouseEnter={() => setHoveredStageId(seg.id)}
                      onMouseLeave={() => setHoveredStageId(null)}
                      onClick={() => router.push(`/leads?stage=${encodeURIComponent(seg.id)}`)}
                    />
                  );
                })}
              </svg>

              {/* Centro da Rosca com números bidirecionais */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                <span className="text-lg font-extrabold text-[#18181b] tabular-nums leading-tight">
                  <AnimatedNumber
                    value={activeHoveredStage ? activeHoveredStage.count : totalLeads}
                    format={(v) => String(Math.round(v))}
                    duration={0.65}
                  />{" "}
                  <span className="text-xs font-bold text-[#64748b]">leads</span>
                </span>
                <span className="text-[11px] font-bold text-[#6c63ff] tabular-nums mt-0.5 truncate max-w-[120px]">
                  {activeHoveredStage ? (
                    <>
                      {activeHoveredStage.sharePct}% · {maskCurrency(fmtBRL(activeHoveredStage.amountCents))}
                    </>
                  ) : (
                    <AnimatedNumber
                      value={totalFunnelCents}
                      format={fmtBRL}
                      duration={0.75}
                    />
                  )}
                </span>
              </div>
            </div>

            {/* Lista lateral com stagger e hover sincronizado */}
            <div className="w-full sm:max-w-[215px] space-y-1.5">
              {activeHoveredStage ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.16 }}
                  className="rounded-xl bg-[#18181b] text-white p-3 text-xs space-y-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeHoveredStage.color }}
                    />
                    <span className="font-extrabold truncate">{activeHoveredStage.title}</span>
                  </div>
                  <p className="text-white/85 tabular-nums">
                    {activeHoveredStage.count} lead(s) · {activeHoveredStage.sharePct}%
                  </p>
                  <p className="font-bold text-[#a5b4fc] tabular-nums">
                    {maskCurrency(fmtBRL(activeHoveredStage.amountCents))}
                  </p>
                </motion.div>
              ) : (
                stages
                  .filter((s) => s.count > 0)
                  .slice(0, 4)
                  .map((s, idx) => (
                    <motion.button
                      key={s.id}
                      type="button"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{
                        opacity: 1,
                        x: 0,
                        scale: hoveredStageId === s.id ? 1.03 : 1,
                      }}
                      transition={{
                        duration: 0.25,
                        delay: mounted ? 0 : idx * 0.04,
                        ease: EASE_EXPO,
                      }}
                      onMouseEnter={() => setHoveredStageId(s.id)}
                      onMouseLeave={() => setHoveredStageId(null)}
                      onClick={() => router.push(`/leads?stage=${encodeURIComponent(s.id)}`)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#eef0f6] hover:border-[#6c63ff]/40 text-xs cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="font-semibold text-[#18181b] truncate">{s.title}</span>
                      </span>
                      <span className="font-bold text-[#64748b] tabular-nums shrink-0">
                        <AnimatedNumber
                          value={s.sharePct}
                          format={(v) => `${Math.round(v)}%`}
                          duration={0.65}
                        />{" "}
                        ·{" "}
                        <AnimatedNumber
                          value={s.amountCents}
                          format={fmtBRL}
                          duration={0.65}
                        />
                      </span>
                    </motion.button>
                  ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
