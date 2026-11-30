"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import type { Invoice } from "@/components/financeiro/types";
import { formatShortBRL } from "@/lib/finance/sync";
import type { DateRange } from "./finance-period-calendar";

interface FinanceWhiteChartProps {
  invoices: Invoice[];
  monthlyGoal: number | null;
  selectedRange?: DateRange | null;
}

interface ChartBucket {
  key: string;
  label: string;
  income: number;
  expense: number;
  profit: number;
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

export const FinanceWhiteChart: React.FC<FinanceWhiteChartProps> = ({
  invoices,
  monthlyGoal,
  selectedRange,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const { buckets, totalNet, totalIncome, goalPct } = useMemo(() => {
    const getInvDate = (inv: Invoice) =>
      inv.status === "received" && inv.receivedAt
        ? inv.receivedAt.slice(0, 10)
        : (inv.dueDate || "").slice(0, 10);

    let list: ChartBucket[] = [];

    if (selectedRange) {
      const [sy, sm, sd] = selectedRange.start.split("-").map(Number);
      const [ey, em, ed] = selectedRange.end.split("-").map(Number);
      const start = new Date(sy, sm - 1, sd);
      const end = new Date(ey, em - 1, ed);
      const diffDays = Math.max(
        1,
        Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
      );

      const maxPoints = 6;
      const step = Math.max(1, Math.ceil(diffDays / maxPoints));

      for (let i = 0; i < diffDays; i += step) {
        const cStart = new Date(sy, sm - 1, sd + i);
        const cEnd = new Date(
          Math.min(end.getTime(), new Date(sy, sm - 1, sd + i + step - 1).getTime())
        );
        const sYMD = `${cStart.getFullYear()}-${String(cStart.getMonth() + 1).padStart(
          2,
          "0"
        )}-${String(cStart.getDate()).padStart(2, "0")}`;
        const eYMD = `${cEnd.getFullYear()}-${String(cEnd.getMonth() + 1).padStart(
          2,
          "0"
        )}-${String(cEnd.getDate()).padStart(2, "0")}`;
        const label = `${String(cStart.getDate()).padStart(2, "0")}/${String(
          cStart.getMonth() + 1
        ).padStart(2, "0")}`;

        let income = 0;
        let expense = 0;
        for (const inv of invoices) {
          if (inv.status !== "received") continue;
          const dStr = getInvDate(inv);
          if (dStr < sYMD || dStr > eYMD) continue;
          if (inv.kind === "expense") expense += Number(inv.amount) || 0;
          else income += Number(inv.amount) || 0;
        }
        list.push({
          key: `${sYMD}-${eYMD}`,
          label,
          income,
          expense,
          profit: income - expense,
        });
      }
    } else {
      // Default: 6 intervals of the current month (e.g. 01/11, 06/11, 11/11, 16/11, 21/11, 26/11)
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth();
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const checkpoints = [1, 6, 11, 16, 21, 26];

      list = checkpoints.map((startDay, idx) => {
        const endDay =
          idx < checkpoints.length - 1 ? checkpoints[idx + 1] - 1 : daysInMonth;
        const sYMD = `${y}-${String(m + 1).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`;
        const eYMD = `${y}-${String(m + 1).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;
        const label = `${String(startDay).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}`;

        let income = 0;
        let expense = 0;
        for (const inv of invoices) {
          if (inv.status !== "received") continue;
          const dStr = getInvDate(inv);
          if (dStr < sYMD || dStr > eYMD) continue;
          if (inv.kind === "expense") expense += Number(inv.amount) || 0;
          else income += Number(inv.amount) || 0;
        }
        return {
          key: `${sYMD}-${eYMD}`,
          label,
          income,
          expense,
          profit: income - expense,
        };
      });
    }

    // Build cumulative curve for smooth upward visual
    let runningIncome = 0;
    let runningProfit = 0;
    const cumulative = list.map((b) => {
      runningIncome += b.income;
      runningProfit += b.profit;
      return {
        ...b,
        income: runningIncome,
        profit: runningProfit,
      };
    });

    const pct =
      monthlyGoal && monthlyGoal > 0
        ? Math.round((runningIncome / monthlyGoal) * 100)
        : runningIncome > 0
          ? 100
          : 0;

    return {
      buckets: cumulative,
      totalNet: runningProfit,
      totalIncome: runningIncome,
      goalPct: pct,
    };
  }, [invoices, monthlyGoal, selectedRange]);

  const width = 420;
  const height = 148;
  const padLeft = 18;
  const padRight = 18;
  const padTop = 30;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const baselineY = padTop + plotH;

  const { points, linePath, areaPath } = useMemo(() => {
    const maxVal = Math.max(1, ...buckets.map((b) => Math.max(0, b.profit)));
    const stepX = buckets.length > 1 ? plotW / (buckets.length - 1) : 0;

    const pts = buckets.map((b, idx) => {
      const x = buckets.length > 1 ? padLeft + idx * stepX : padLeft + plotW / 2;
      const ratio = Math.max(0, b.profit) / maxVal;
      const y = baselineY - Math.max(0.08, ratio * 0.85) * plotH;
      return { ...b, x, y };
    });

    const lp = buildSmoothPath(pts.map((p) => ({ x: p.x, y: p.y })));
    const ap =
      pts.length > 0
        ? `${lp} L ${pts[pts.length - 1].x} ${baselineY} L ${pts[0].x} ${baselineY} Z`
        : "";

    return { points: pts, linePath: lp, areaPath: ap };
  }, [buckets, plotW, plotH, baselineY]);

  const activeIdx =
    hoveredIdx !== null && points[hoveredIdx]
      ? hoveredIdx
      : Math.max(0, points.length - 1);
  const activePoint = points[activeIdx];

  return (
    <div className="bg-white text-[#18181b] rounded-[22px] p-4 shadow-sm border border-white/60 flex flex-col justify-between h-full select-none">
      {/* Top Metric Header (like attachment) */}
      <div>
        <div className="flex items-center gap-2 text-[#18181b]">
          <span className="w-6 h-6 rounded-lg bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center shrink-0">
            <CalendarIcon className="w-3.5 h-3.5" strokeWidth={2.2} />
          </span>
          <span className="text-[13px] font-extrabold tracking-tight">
            {selectedRange ? "Resumo do período" : "Resumo do mês"}
          </span>
        </div>

        <div className="mt-2.5 flex items-baseline gap-2.5">
          <span className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#18181b]">
            {formatShortBRL(totalNet)}
          </span>
          <span
            className={`text-xs font-extrabold ${
              totalNet >= 0 ? "text-[#16a34a]" : "text-[#dc2626]"
            }`}
          >
            {totalNet >= 0 ? `↑ +${goalPct}%` : `↓ ${formatShortBRL(totalIncome)}`}
          </span>
        </div>
      </div>

      {/* Smooth Purple Line + Lavender Area Chart inside White Card */}
      <div className="relative w-full mt-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[148px] overflow-visible"
          role="img"
          aria-label="Evolução financeira"
        >
          <defs>
            <linearGradient id="finLavenderArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6c63ff" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#6c63ff" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal dashed lines */}
          {[0.33, 0.66].map((f) => (
            <line
              key={f}
              x1={padLeft}
              y1={baselineY - f * plotH}
              x2={padLeft + plotW}
              y2={baselineY - f * plotH}
              stroke="#eef0f6"
              strokeDasharray="3 4"
              strokeWidth={1}
            />
          ))}

          {/* Baseline */}
          <line
            x1={padLeft}
            y1={baselineY}
            x2={padLeft + plotW}
            y2={baselineY}
            stroke="#eef0f6"
            strokeWidth={1}
          />

          {/* Area + Smooth Line */}
          {areaPath && (
            <path
              d={areaPath}
              fill="url(#finLavenderArea)"
              style={{ opacity: mounted ? 1 : 0, transition: "opacity 600ms ease" }}
            />
          )}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#6c63ff"
              strokeWidth={2.4}
              strokeLinecap="round"
              style={{ opacity: mounted ? 1 : 0, transition: "opacity 600ms ease" }}
            />
          )}

          {/* Nodes + Vertical Hairlines + X Labels */}
          {points.map((pt, idx) => {
            const isActive = activeIdx === idx;
            return (
              <g
                key={pt.key}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(idx)}
              >
                <rect
                  x={pt.x - 24}
                  y={padTop}
                  width={48}
                  height={plotH + 22}
                  fill="transparent"
                />

                <line
                  x1={pt.x}
                  y1={pt.y}
                  x2={pt.x}
                  y2={baselineY}
                  stroke={isActive ? "#6c63ff" : "#e2e8f0"}
                  strokeDasharray={isActive ? "none" : "2 3"}
                  strokeOpacity={isActive ? 0.5 : 0.7}
                  strokeWidth={1}
                />

                {isActive && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={8}
                    fill="#6c63ff"
                    fillOpacity={0.18}
                  />
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 4.5 : 3.2}
                  fill="#6c63ff"
                  stroke="#ffffff"
                  strokeWidth={1.8}
                />

                <text
                  x={pt.x}
                  y={baselineY + 17}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight={isActive ? "700" : "600"}
                  fill={isActive ? "#18181b" : "#94a3b8"}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Lavender Value Callout Pill above active point */}
        {activePoint && (
          <div
            className="pointer-events-none absolute transition-all duration-200 z-10"
            style={{
              left: `clamp(4px, calc(${(activePoint.x / width) * 100}% - 34px), calc(100% - 84px))`,
              top: `max(0px, calc(${(activePoint.y / height) * 100}% - 30px))`,
            }}
          >
            <div className="px-2.5 py-0.5 rounded-full bg-[#ece8fd] border border-[#dcd4fc] text-[#4c1d95] text-[10.5px] font-extrabold shadow-xs whitespace-nowrap">
              {formatShortBRL(activePoint.profit)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
