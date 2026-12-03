"use client";

import React from "react";
import {
  Clock,
  CheckCircle2,
  PlayCircle,
  CheckCheck,
  XCircle,
  UserX,
  Video,
  PhoneCall,
  MonitorPlay,
  RotateCcw,
  Sparkles,
  Building2,
  Calendar as CalendarIcon,
  Ban,
  type LucideIcon,
} from "lucide-react";
import type { CalendarEvent, CalendarEventStatus, CalendarTaskPhase } from "./types";

export function getCalendarTaskPhase(ev: Pick<CalendarEvent, "completed" | "status" | "end_at" | "start_at" | "date" | "time" | "all_day">): CalendarTaskPhase {
  if (ev.completed || ev.status === "completed") {
    return "completed";
  }
  const deadlineIso = ev.all_day
    ? ev.end_at || (ev.date ? `${ev.date}T23:59:59` : "")
    : ev.start_at || ev.end_at || (ev.date ? `${ev.date}T${ev.time || "23:59"}:00` : "");
  if (deadlineIso) {
    const deadlineMs = new Date(deadlineIso).getTime();
    if (Number.isFinite(deadlineMs) && deadlineMs < Date.now()) {
      return "overdue";
    }
  }
  return "waiting";
}

export const CALENDAR_TASK_PHASE_META: Record<
  CalendarTaskPhase,
  { label: string; bg: string; text: string; border: string }
> = {
  waiting: {
    label: "Aguardando",
    bg: "#fafa33",
    text: "#787100",
    border: "#e5e515",
  },
  completed: {
    label: "Concluído",
    bg: "#5ee67e",
    text: "#14532d",
    border: "#34d399",
  },
  overdue: {
    label: "Passou da hora",
    bg: "#e0312d",
    text: "#450a0a",
    border: "#dc2626",
  },
};

export interface CalendarStatusMeta {
  value: CalendarEventStatus;
  label: string;
  color: string;
  barColor: string;
  barWidth: string;
  icon: LucideIcon;
  cardClass: string;
  badgeClass: string;
  buttonIdleClass: string;
  buttonActiveClass: string;
}

export const CALENDAR_STATUS_CONFIG: Record<CalendarEventStatus, CalendarStatusMeta> = {
  scheduled: {
    value: "scheduled",
    label: "Agendado",
    color: "#6c63ff",
    barColor: "#fb923c",
    barWidth: "35%",
    icon: Clock,
    cardClass: "bg-[#f1effe] border-[#6c63ff]/40 text-[#1e1b4b]",
    badgeClass: "bg-[#f1effe] text-[#5b52e5] border-[#6c63ff]/30",
    buttonIdleClass:
      "bg-[#f8f7ff] border-[#6c63ff]/20 text-[#5b52e5] hover:bg-[#f1effe] hover:border-[#6c63ff]/45",
    buttonActiveClass:
      "bg-[#6c63ff] border-[#6c63ff] text-white shadow-sm shadow-[#6c63ff]/25",
  },
  confirmed: {
    value: "confirmed",
    label: "Confirmado",
    color: "#16a34a",
    barColor: "#22c55e",
    barWidth: "60%",
    icon: CheckCircle2,
    cardClass: "bg-emerald-50 border-emerald-400/50 text-emerald-950",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    buttonIdleClass:
      "bg-emerald-50/50 border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300",
    buttonActiveClass:
      "bg-emerald-600 border-emerald-600 text-white shadow-sm shadow-emerald-600/25",
  },
  in_progress: {
    value: "in_progress",
    label: "Em andamento",
    color: "#0284c7",
    barColor: "#38bdf8",
    barWidth: "80%",
    icon: PlayCircle,
    cardClass: "bg-sky-50 border-sky-400/50 text-sky-950",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    buttonIdleClass:
      "bg-sky-50/50 border-sky-200 text-sky-700 hover:bg-sky-50 hover:border-sky-300",
    buttonActiveClass:
      "bg-sky-600 border-sky-600 text-white shadow-sm shadow-sky-600/25",
  },
  completed: {
    value: "completed",
    label: "Concluído",
    color: "#0d9488",
    barColor: "#14b8a6",
    barWidth: "100%",
    icon: CheckCheck,
    cardClass: "bg-teal-50 border-teal-400/50 text-teal-950",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
    buttonIdleClass:
      "bg-teal-50/50 border-teal-200 text-teal-700 hover:bg-teal-50 hover:border-teal-300",
    buttonActiveClass:
      "bg-teal-600 border-teal-600 text-white shadow-sm shadow-teal-600/25",
  },
  cancelled: {
    value: "cancelled",
    label: "Cancelado",
    color: "#dc2626",
    barColor: "#ef4444",
    barWidth: "100%",
    icon: XCircle,
    cardClass: "bg-red-50/80 border-red-300 text-red-800 opacity-70 line-through",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
    buttonIdleClass:
      "bg-red-50/50 border-red-200 text-red-700 hover:bg-red-50 hover:border-red-300",
    buttonActiveClass:
      "bg-red-600 border-red-600 text-white shadow-sm shadow-red-600/25",
  },
  no_show: {
    value: "no_show",
    label: "No-show",
    color: "#d97706",
    barColor: "#f59e0b",
    barWidth: "100%",
    icon: UserX,
    cardClass: "bg-amber-50 border-amber-400/50 text-amber-950",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    buttonIdleClass:
      "bg-amber-50/50 border-amber-200 text-amber-800 hover:bg-amber-50 hover:border-amber-300",
    buttonActiveClass:
      "bg-amber-500 border-amber-500 text-white shadow-sm shadow-amber-500/25",
  },
};

export const CALENDAR_STATUS_LIST: CalendarStatusMeta[] = [
  CALENDAR_STATUS_CONFIG.scheduled,
  CALENDAR_STATUS_CONFIG.confirmed,
  CALENDAR_STATUS_CONFIG.in_progress,
  CALENDAR_STATUS_CONFIG.completed,
  CALENDAR_STATUS_CONFIG.cancelled,
  CALENDAR_STATUS_CONFIG.no_show,
];

export function getCalendarStatusMeta(
  status?: CalendarEventStatus | null,
  completed?: boolean
): CalendarStatusMeta {
  const resolved: CalendarEventStatus =
    status || (completed ? "completed" : "scheduled");
  return CALENDAR_STATUS_CONFIG[resolved] || CALENDAR_STATUS_CONFIG.scheduled;
}

export function getCategoryIcon(category?: string | null, isBlock?: boolean): LucideIcon {
  if (isBlock) return Ban;
  const c = (category || "").toLowerCase();
  if (c.includes("reuni")) return Video;
  if (c.includes("follow") || c.includes("lig")) return PhoneCall;
  if (c.includes("demo")) return MonitorPlay;
  if (c.includes("retor")) return RotateCcw;
  if (c.includes("sess")) return Sparkles;
  if (c.includes("entreg")) return Building2;
  return CalendarIcon;
}

export interface FlatCardTheme {
  bg: string;
  border: string;
  bar: string;
}

const FLAT_CARD_THEMES: Record<string, FlatCardTheme> = {
  "#6c63ff": { bg: "#6c63ff", border: "#4f46e5", bar: "#3730a3" },
  "#3b82f6": { bg: "#3b82f6", border: "#1d4ed8", bar: "#1e3a8a" },
  "#0ea5e9": { bg: "#0ea5e9", border: "#0369a1", bar: "#0c4a6e" },
  "#10b981": { bg: "#10b981", border: "#047857", bar: "#064e3b" },
  "#f59e0b": { bg: "#f59e0b", border: "#d97706", bar: "#92400e" },
  "#ec4899": { bg: "#ec4899", border: "#be185d", bar: "#831843" },
  "#ef4444": { bg: "#ef4444", border: "#b91c1c", bar: "#7f1d1d" },
  "#64748b": { bg: "#64748b", border: "#334155", bar: "#1e293b" },
};

function darkenHex(hex: string, factor: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - factor)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - factor)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - factor)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`;
}

export function getFlatCardTheme(
  customColor?: string | null,
  category?: string | null
): FlatCardTheme {
  const normalized = (customColor || "").trim().toLowerCase();
  if (normalized && FLAT_CARD_THEMES[normalized]) {
    return FLAT_CARD_THEMES[normalized];
  }
  if (normalized && /^#[0-9a-f]{6}$/i.test(normalized)) {
    return {
      bg: normalized,
      border: darkenHex(normalized, 0.24),
      bar: darkenHex(normalized, 0.4),
    };
  }
  const c = (category || "").toLowerCase();
  if (c.includes("demo")) return FLAT_CARD_THEMES["#ec4899"];
  if (c.includes("follow")) return FLAT_CARD_THEMES["#f59e0b"];
  if (c.includes("retor")) return FLAT_CARD_THEMES["#3b82f6"];
  if (c.includes("sess")) return FLAT_CARD_THEMES["#10b981"];
  if (c.includes("entreg")) return FLAT_CARD_THEMES["#0ea5e9"];
  return FLAT_CARD_THEMES["#6c63ff"];
}
