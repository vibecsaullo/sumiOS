"use client";

import React, { useState, useMemo, useEffect } from "react";
import type { Lead, Column } from "@/components/leads/types";

interface LeadsPerformanceChartProps {
  columns: Column[];
  leads: Lead[];
}

interface StagePoint {
  id: string;
  label: string;
  color: string;
  count: number;
  sharePct: number;
  x: number;
  y: number;
}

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

export const LeadsPerformanceChart: React.FC<LeadsPerformanceChartProps> = ({
  columns,
  leads,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const sortedCols = useMemo(
    () => [...columns].sort((a, b) => a.order - b.order),
    [columns]
  );

  const width = 640;
  const height = 205;
  const padLeft = 28;
  const padRight = 44;
  const padTop = 32;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const { points, maxCount, totalCount } = useMemo(() => {
    const total = leads.length;
    const raw = sortedCols.map((col) => {
      const count = leads.filter((l) => l.columnId === col.id).length;
      return {
        id: col.id,
        label: col.title,
        color: col.dotColor || "#6c63ff",
        count,
        sharePct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });

    const maxC = Math.max(1, ...raw.map((r) => r.count));
    const stepX = raw.length > 1 ? plotW / (raw.length - 1) : 0;

    const pts: StagePoint[] = raw.map((item, idx) => {
      const x = raw.length > 1 ? padLeft + idx * stepX : padLeft + plotW / 2;
      const ratio = item.count / maxC;
      const y = baselineY - Math.max(0.06, ratio) * (plotH * 0.85);
      return { ...item, x, y };
    });

    return { points: pts, maxCount: maxC, totalCount: total };
  }, [sortedCols, leads, plotW, plotH, baselineY]);

  const primaryPath = useMemo(
    () => buildSmoothPath(points.map((p) => ({ x: p.x, y: p.y }))),
    [points]
  );

  const primaryAreaPath = useMemo(() => {
    if (points.length === 0) return "";
    const first = points[0];
    const last = points[points.length - 1];
    return `${primaryPath} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
  }, [primaryPath, points, baselineY]);

  // Vertical hairline bars distributed across plot width
  const verticalBars = useMemo(() => {
    if (points.length < 2) return [];
    const barCount = 52;
    const bars: { x: number; yTop: number; color: string }[] = [];
    for (let i = 0; i <= barCount; i++) {
      const t = i / barCount;
      const x = padLeft + t * plotW;
      const scaled = t * (points.length - 1);
      const idx0 = Math.floor(scaled);
      const idx1 = Math.min(points.length - 1, idx0 + 1);
      const frac = scaled - idx0;
      const smoothFrac = frac * frac * (3 - 2 * frac);
      const yTop = points[idx0].y * (1 - smoothFrac) + points[idx1].y * smoothFrac;
      const color = smoothFrac < 0.5 ? points[idx0].color : points[idx1].color;
      bars.push({ x, yTop, color });
    }
    return bars;
  }, [points, plotW]);

  const activeIdx = useMemo(() => {
    if (hoveredIdx !== null && points[hoveredIdx]) return hoveredIdx;
    if (points.length === 0) return 0;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i].count > points[best].count) best = i;
    }
    return best;
  }, [hoveredIdx, points]);

  const activePoint = points[activeIdx];
  const yTicks = [100, 50, 0];

  if (points.length === 0) {
    return (
      <div className="h-[205px] flex items-center justify-center text-xs text-[#94a3b8]">
        Nenhuma etapa configurada no funil de Leads.
      </div>
    );
  }

  return (
    <div className="w-full select-none">
      {/* Stage Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-2">
        {points.map((pt, idx) => {
          const isSelected = activeIdx === idx;
          return (
            <button
              key={pt.id}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx(idx)}
              className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition-opacity cursor-pointer ${
                isSelected ? "text-[#18181b]" : "text-[#64748b] hover:text-[#18181b]"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: pt.color }}
              />
              <span>{pt.label}</span>
              <span className="text-[10.5px] font-bold text-[#94a3b8]">
                {pt.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Chart */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[205px] overflow-visible"
          role="img"
          aria-label="Gráfico de distribuição de leads por etapa"
        >
          <defs>
            <linearGradient id="leadsOnlyAreaGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6c63ff" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#06b6d4" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#16a34a" stopOpacity="0.24" />
            </linearGradient>
            <linearGradient id="leadsOnlyStrokeGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6c63ff" />
              <stop offset="50%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#16a34a" />
            </linearGradient>
          </defs>

          {/* Horizontal dashed grid lines + Right Y-axis count labels */}
          {yTicks.map((pct) => {
            const y = baselineY - (pct / 100) * (plotH * 0.85);
            const labelText = `${Math.round((pct / 100) * maxCount)}`;
            return (
              <g key={pct}>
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
                  x={padLeft + plotW + 10}
                  y={y + 4}
                  fontSize="10"
                  fontWeight="600"
                  fill="#94a3b8"
                >
                  {labelText}
                </text>
              </g>
            );
          })}

          {/* Vertical hairline bars */}
          {verticalBars.map((b, i) => (
            <line
              key={i}
              x1={b.x}
              y1={mounted ? b.yTop + 2 : baselineY}
              x2={b.x}
              y2={baselineY}
              stroke={b.color}
              strokeOpacity={0.24}
              strokeWidth={1.6}
              style={{ transition: "y1 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
            />
          ))}

          {/* Area + Curve */}
          {primaryAreaPath && (
            <path
              d={primaryAreaPath}
              fill="url(#leadsOnlyAreaGrad)"
              style={{ opacity: mounted ? 1 : 0, transition: "opacity 650ms ease" }}
            />
          )}
          {primaryPath && (
            <path
              d={primaryPath}
              fill="none"
              stroke="url(#leadsOnlyStrokeGrad)"
              strokeWidth={2.6}
              strokeLinecap="round"
              style={{ opacity: mounted ? 1 : 0, transition: "opacity 650ms ease" }}
            />
          )}

          {/* Colored baseline strip */}
          {points.map((pt, idx) => {
            const segW = plotW / points.length;
            const segX = padLeft + idx * segW;
            return (
              <rect
                key={`seg-${pt.id}`}
                x={segX + 2}
                y={baselineY + 4}
                width={Math.max(8, segW - 4)}
                height={4}
                rx={2}
                fill={pt.color}
                opacity={activeIdx === idx ? 1 : 0.45}
                style={{ transition: "opacity 200ms ease" }}
              />
            );
          })}

          {/* Stage Nodes + X Labels */}
          {points.map((pt, idx) => {
            const isActive = activeIdx === idx;
            return (
              <g
                key={`node-${pt.id}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(idx)}
              >
                <rect
                  x={pt.x - 28}
                  y={padTop}
                  width={56}
                  height={plotH + 30}
                  fill="transparent"
                />

                {isActive && (
                  <>
                    <line
                      x1={pt.x}
                      y1={pt.y}
                      x2={pt.x}
                      y2={baselineY}
                      stroke={pt.color}
                      strokeDasharray="3 3"
                      strokeOpacity={0.55}
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={10}
                      fill={pt.color}
                      fillOpacity={0.18}
                    />
                  </>
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5 : 3.5}
                  fill={isActive ? pt.color : "#ffffff"}
                  stroke={pt.color}
                  strokeWidth={2.2}
                  style={{ transition: "all 200ms ease" }}
                />

                <text
                  x={pt.x}
                  y={baselineY + 20}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={isActive ? "700" : "600"}
                  fill={isActive ? "#18181b" : "#94a3b8"}
                >
                  {pt.label.length > 11 ? `${pt.label.slice(0, 10)}…` : pt.label}
                </text>
                <text
                  x={pt.x}
                  y={baselineY + 32}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill={pt.color}
                >
                  {pt.sharePct}%
                </text>
              </g>
            );
          })}
        </svg>

        {/* Floating Dark Tooltip Pill */}
        {activePoint && (
          <div
            className="pointer-events-none absolute top-1 transition-all duration-200 z-10"
            style={{
              left: `clamp(8px, calc(${(activePoint.x / width) * 100}% - 68px), calc(100% - 160px))`,
            }}
          >
            <div className="bg-[#18181b] text-white rounded-2xl px-3.5 py-2 shadow-xl flex items-center gap-2.5 border border-white/10">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0"
                style={{ backgroundColor: `${activePoint.color}35`, color: "#ffffff" }}
              >
                {activePoint.count}
              </span>
              <div className="leading-tight">
                <div className="text-[11.5px] font-extrabold whitespace-nowrap">
                  {activePoint.label}
                </div>
                <div className="text-[10px] text-white/75 font-medium whitespace-nowrap">
                  {totalCount > 0
                    ? `${activePoint.sharePct}% dos leads do período`
                    : "Nenhum lead no período"}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
