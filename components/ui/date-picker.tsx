"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

interface DatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
const MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function formatDisplay(val: string): string {
  if (!val) return "";
  const parts = val.split("-");
  if (parts.length !== 3) return val;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function toYMD(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  placeholder = "Selecionar data",
  className = "",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const popWidth = 288; // w-72
    const popHeight = 330;
    const margin = 8;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, rect.right - popWidth);
    }

    let top = rect.bottom + 8;
    if (top + popHeight > window.innerHeight - margin && rect.top - popHeight - 8 > margin) {
      top = rect.top - popHeight - 8;
    }

    setCoords({ top, left });
  }, []);

  const initialDate = (() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m] = value.split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  })();

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  useEffect(() => {
    if (isOpen) {
      updatePosition();
      if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [y, m] = value.split("-").map(Number);
        setViewYear(y);
        setViewMonth(m - 1);
      }
    }
  }, [isOpen, value, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleReposition = () => updatePosition();
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
    };
  }, [isOpen, updatePosition]);

  const now = new Date();
  const todayStr = toYMD(now.getFullYear(), now.getMonth(), now.getDate());

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const cells: { day: number; monthOffset: -1 | 0 | 1; ymd: string }[] = [];

  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
    const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
    cells.push({ day: d, monthOffset: -1, ymd: toYMD(prevY, prevM, d) });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, monthOffset: 0, ymd: toYMD(viewYear, viewMonth, d) });
  }

  const remaining = 42 - cells.length;
  for (let d = 1; d <= remaining; d++) {
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
    cells.push({ day: d, monthOffset: 1, ymd: toYMD(nextY, nextM, d) });
  }

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-[#f8f9fc] hover:bg-white border rounded-full px-4 py-2.5 text-xs sm:text-sm transition-all cursor-pointer ${
          isOpen
            ? "border-[#6c63ff] bg-white ring-2 ring-[#6c63ff]/15"
            : "border-[#eef0f6]"
        }`}
      >
        <span className={value ? "text-[#18181b] font-medium" : "text-[#94a3b8]"}>
          {value ? formatDisplay(value) : placeholder}
        </span>
        <Calendar className="w-4 h-4 text-[#6c63ff] shrink-0" strokeWidth={1.8} />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: coords.top, left: coords.left }}
            className="fixed w-72 bg-white border border-[#eef0f6] rounded-[24px] shadow-2xl p-4 z-[9999] animate-scale-in select-none"
          >
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-extrabold text-[#18181b] tracking-tight">
              {MONTHS_PT[viewMonth]} {viewYear}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] hover:text-[#6c63ff] text-[#475569] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] hover:text-[#6c63ff] text-[#475569] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekdays */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((w, i) => (
              <div
                key={i}
                className="text-center text-[10.5px] font-bold text-[#94a3b8] py-1"
              >
                {w}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              const isSelected = value === cell.ymd;
              const isToday = todayStr === cell.ymd;
              const isOutside = cell.monthOffset !== 0;

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onChange(cell.ymd);
                    setIsOpen(false);
                  }}
                  className={`h-8 w-8 mx-auto rounded-full text-xs flex items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#6c63ff] text-white font-bold shadow-sm"
                      : isToday
                      ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                      : isOutside
                      ? "text-[#cbd5e1] hover:bg-[#f8f9fc]"
                      : "text-[#18181b] font-medium hover:bg-[#f4f5f9]"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-3 mt-3 border-t border-[#eef0f6]">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setIsOpen(false);
              }}
              className="px-3 py-1 rounded-full text-xs font-semibold text-[#64748b] hover:bg-[#f4f5f9] hover:text-[#18181b] transition-colors cursor-pointer"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(todayStr);
                setIsOpen(false);
              }}
              className="px-3.5 py-1 rounded-full text-xs font-bold bg-[#f1effe] text-[#6c63ff] hover:bg-[#e5e0fe] transition-colors cursor-pointer"
            >
              Hoje
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
