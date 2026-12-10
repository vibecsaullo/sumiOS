"use client";

import React, { useMemo } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import type { Invoice } from "@/components/financeiro/types";
import { formatShortBRL } from "@/lib/finance/sync";
import { formatYmdInTz, getTodayYmdInTz } from "@/lib/date/timezone";

export interface DateRange {
  start: string; // YYYY-MM-DD
  end: string;   // YYYY-MM-DD
}

interface FinancePeriodCalendarProps {
  invoices: Invoice[];
  viewYear: number;
  viewMonth: number; // 0-11
  onChangeMonth: (year: number, month: number) => void;
  selectedRange: DateRange | null;
  onChangeRange: (range: DateRange | null) => void;
}

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

function toYMD(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function formatShortBR(ymd: string): string {
  const [, m, d] = ymd.split("-");
  return `${d}/${m}`;
}

export const FinancePeriodCalendar: React.FC<FinancePeriodCalendarProps> = ({
  invoices,
  viewYear,
  viewMonth,
  onChangeMonth,
  selectedRange,
  onChangeRange,
}) => {
  const monthLabel = useMemo(() => {
    const raw = new Intl.DateTimeFormat("pt-BR", {
      month: "short",
      year: "numeric",
    }).format(new Date(viewYear, viewMonth, 1));
    const clean = raw.replace(".", "");
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }, [viewYear, viewMonth]);

  // Aggregate daily received income/expense for the viewed month
  const { dailyTotals, maxDayAmount } = useMemo(() => {
    const map = new Map<string, number>();
    let maxVal = 0;
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;

    for (const inv of invoices) {
      const rawDate =
        inv.status === "received" && inv.receivedAt
          ? inv.receivedAt
          : inv.dueDate || "";
      const dateStr =
        rawDate.length > 10 ? formatYmdInTz(rawDate) : rawDate.slice(0, 10);
      if (!dateStr.startsWith(monthPrefix)) continue;

      const prev = map.get(dateStr) || 0;
      const next = prev + (Number(inv.amount) || 0);
      map.set(dateStr, next);
      if (next > maxVal) maxVal = next;
    }

    return { dailyTotals: map, maxDayAmount: maxVal };
  }, [invoices, viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; ymd: string | null; amount: number }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null, ymd: null, amount: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = toYMD(viewYear, viewMonth, d);
      cells.push({ day: d, ymd, amount: dailyTotals.get(ymd) || 0 });
    }
    return cells;
  }, [viewYear, viewMonth, dailyTotals]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) onChangeMonth(viewYear - 1, 11);
    else onChangeMonth(viewYear, viewMonth - 1);
  };

  const todayYmd = getTodayYmdInTz();
  const [nowY, nowM] = todayYmd.split("-").map(Number);
  const isNextMonthBlocked =
    viewYear > nowY ||
    (viewYear === nowY && viewMonth >= (nowM || 1) - 1);

  const handleNextMonth = () => {
    if (isNextMonthBlocked) return;
    if (viewMonth === 11) onChangeMonth(viewYear + 1, 0);
    else onChangeMonth(viewYear, viewMonth + 1);
  };

  const handleDayClick = (ymd: string) => {
    if (!selectedRange || selectedRange.start !== selectedRange.end) {
      onChangeRange({ start: ymd, end: ymd });
      return;
    }
    if (ymd < selectedRange.start) {
      onChangeRange({ start: ymd, end: selectedRange.start });
    } else if (ymd === selectedRange.start) {
      onChangeRange(null);
    } else {
      onChangeRange({ start: selectedRange.start, end: ymd });
    }
  };

  const getTileStyle = (amount: number, isSelected: boolean, isEdge: boolean) => {
    if (isEdge) {
      return "bg-[#18181b] text-white ring-2 ring-[#6c63ff]/40 shadow-sm";
    }
    if (isSelected) {
      return "bg-[#6c63ff] text-white";
    }
    if (amount <= 0 || maxDayAmount <= 0) {
      return "bg-[#f4f5f9] text-[#64748b] hover:bg-[#ece8fd] hover:text-[#4c1d95]";
    }
    const ratio = amount / maxDayAmount;
    if (ratio >= 0.75) return "bg-[#34d399] text-[#064e3b]";
    if (ratio >= 0.45) return "bg-[#6ee7b7] text-[#065f46]";
    if (ratio >= 0.2) return "bg-[#a7f3d0] text-[#065f46]";
    return "bg-[#d1fae5] text-[#065f46]";
  };

  return (
    <div className="bg-white text-[#18181b] rounded-[22px] p-4 shadow-sm border border-white/60 flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
        <div className="min-w-0">
          <h3 className="text-xs font-extrabold text-[#18181b] leading-tight">
            Período
          </h3>
          <p className="text-[10px] text-[#64748b] font-medium whitespace-nowrap">
            {selectedRange
              ? selectedRange.start === selectedRange.end
                ? `Dia ${formatShortBR(selectedRange.start)}`
                : `${formatShortBR(selectedRange.start)} – ${formatShortBR(selectedRange.end)}`
              : "Filtrar por data"}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedRange && (
            <button
              type="button"
              onClick={() => onChangeRange(null)}
              title="Limpar seleção"
              className="w-6 h-6 rounded-full bg-[#f4f5f9] hover:bg-[#ece8fd] text-[#64748b] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Mês anterior"
            className="w-6 h-6 rounded-full bg-[#f4f5f9] hover:bg-[#ece8fd] text-[#475569] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-bold text-[#18181b] whitespace-nowrap px-1 text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            disabled={isNextMonthBlocked}
            aria-label="Próximo mês"
            title={isNextMonthBlocked ? "Bloqueado para meses futuros no caixa realizado" : "Próximo mês"}
            className="w-6 h-6 rounded-full bg-[#f4f5f9] hover:bg-[#ece8fd] text-[#475569] hover:text-[#6c63ff] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Weekday Headers */}
      <div className="grid grid-cols-7 gap-1 mb-1">
        {WEEKDAYS.map((w, idx) => (
          <div
            key={idx}
            className="text-center text-[9.5px] font-bold text-[#94a3b8]"
          >
            {w}
          </div>
        ))}
      </div>

      {/* Heatmap Tile Grid (inspired by retention heatmap attachment) */}
      <div className="grid grid-cols-7 gap-1">
        {calendarCells.map((cell, idx) => {
          if (!cell.day || !cell.ymd) {
            return <div key={`empty-${idx}`} className="h-7 rounded-lg" />;
          }

          const isSelected = Boolean(
            selectedRange &&
              cell.ymd >= selectedRange.start &&
              cell.ymd <= selectedRange.end
          );
          const isEdge = Boolean(
            selectedRange &&
              (cell.ymd === selectedRange.start || cell.ymd === selectedRange.end)
          );
          const isToday = cell.ymd === todayYmd;

          return (
            <button
              key={cell.ymd}
              type="button"
              onClick={() => handleDayClick(cell.ymd!)}
              title={
                cell.amount > 0
                  ? `${formatShortBR(cell.ymd)}${isToday ? " (Hoje)" : ""}: ${formatShortBRL(cell.amount)}`
                  : `${formatShortBR(cell.ymd)}${isToday ? " (Hoje)" : ""}`
              }
              className={`w-full aspect-square max-h-8 rounded-lg text-[10.5px] font-bold flex items-center justify-center transition-all cursor-pointer ${
                isToday && !isSelected && !isEdge ? "ring-2 ring-[#6c63ff] ring-offset-1" : ""
              } ${getTileStyle(
                cell.amount,
                isSelected,
                isEdge
              )}`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      {/* Intensity Legend (Low -> High like reference) */}
      <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-[#eef0f6]">
        <div className="flex items-center gap-1.5 text-[9.5px] font-semibold text-[#94a3b8]">
          <span>Menor</span>
          <span className="w-3.5 h-2 rounded-full bg-[#d1fae5]" />
          <span className="w-3.5 h-2 rounded-full bg-[#a7f3d0]" />
          <span className="w-3.5 h-2 rounded-full bg-[#6ee7b7]" />
          <span className="w-3.5 h-2 rounded-full bg-[#34d399]" />
          <span>Maior</span>
        </div>
        <span className="text-[10px] font-bold text-[#6c63ff]">
          {selectedRange ? "Período ativo" : "6 meses"}
        </span>
      </div>
    </div>
  );
};
