"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Play,
  Pause,
  RotateCcw,
  VolumeX,
  Maximize2,
  GripHorizontal,
  X,
} from "lucide-react";
import { timerAudio, TIMER_TRACKS } from "@/lib/timer-audio";

export type TimerColorKey = "lavender" | "mint" | "ice" | "coral" | "amber";

export interface TimerTheme {
  id: TimerColorKey;
  name: string;
  base: string;
  darker: string;
  lighter: string;
  pastelBg: string;
  pastelText: string;
}

export const TIMER_THEMES: Record<TimerColorKey, TimerTheme> = {
  lavender: {
    id: "lavender",
    name: "Roxo SumiOS",
    base: "#6c63ff",
    darker: "#3730a3",
    lighter: "#c4b5fd",
    pastelBg: "#ece8fd",
    pastelText: "#4c1d95",
  },
  mint: {
    id: "mint",
    name: "Verde Menta",
    base: "#16a34a",
    darker: "#14532d",
    lighter: "#86efac",
    pastelBg: "#d8f3e5",
    pastelText: "#14532d",
  },
  ice: {
    id: "ice",
    name: "Azul Gelo",
    base: "#0284c7",
    darker: "#0c4a6e",
    lighter: "#7dd3fc",
    pastelBg: "#cff0f8",
    pastelText: "#0c4a6e",
  },
  coral: {
    id: "coral",
    name: "Coral",
    base: "#ff6b3d",
    darker: "#9a3412",
    lighter: "#fdba74",
    pastelBg: "#ffdcd5",
    pastelText: "#7f1d1d",
  },
  amber: {
    id: "amber",
    name: "Âmbar",
    base: "#d97706",
    darker: "#78350f",
    lighter: "#fde68a",
    pastelBg: "#ffe9a8",
    pastelText: "#78350f",
  },
};

interface TimerContextValue {
  seconds: number;
  totalSeconds: number;
  isActive: boolean;
  isRinging: boolean;
  hasStarted: boolean;
  mode: "focus" | "break" | "custom";
  focusLabel: string;
  colorKey: TimerColorKey;
  trackId: string;
  volume: number;
  completedSessions: number;
  widgetVisible: boolean;
  setFocusLabel: (val: string) => void;
  setColorKey: (key: TimerColorKey) => void;
  setTrackId: (id: string) => void;
  setVolume: (vol: number) => void;
  setWidgetVisible: (visible: boolean) => void;
  toggleTimer: () => void;
  startPreset: (minutes: number, newMode: "focus" | "break" | "custom") => void;
  resetTimer: () => void;
  stopRinging: () => void;
}

const TimerContext = createContext<TimerContextValue | null>(null);

export function useTimer() {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error("useTimer must be used within TimerProvider");
  return ctx;
}

export function formatTimerClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const rem = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export const TimerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [totalSeconds, setTotalSeconds] = useState(25 * 60);
  const [seconds, setSeconds] = useState(25 * 60);
  const [isActive, setIsActive] = useState(false);
  const [isRinging, setIsRinging] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [mode, setMode] = useState<"focus" | "break" | "custom">("focus");

  const [focusLabel, setFocusLabel] = useState("Bloco de Foco");
  const [colorKey, setColorKey] = useState<TimerColorKey>("lavender");
  const [trackId, setTrackId] = useState<string>(TIMER_TRACKS[0].id);
  const [volume, setVolume] = useState<number>(0.75);
  const [completedSessions, setCompletedSessions] = useState<number>(0);
  const [widgetVisible, setWidgetVisible] = useState<boolean>(true);

  // Load saved preferences
  useEffect(() => {
    try {
      const savedPrefs = localStorage.getItem("@sumios:timer-prefs-v1");
      if (savedPrefs) {
        const p = JSON.parse(savedPrefs);
        if (p.colorKey && TIMER_THEMES[p.colorKey as TimerColorKey]) setColorKey(p.colorKey);
        if (p.trackId) setTrackId(p.trackId);
        if (typeof p.volume === "number") setVolume(p.volume);
        if (typeof p.focusLabel === "string") setFocusLabel(p.focusLabel);
        if (typeof p.completedSessions === "number") setCompletedSessions(p.completedSessions);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        "@sumios:timer-prefs-v1",
        JSON.stringify({ colorKey, trackId, volume, focusLabel, completedSessions })
      );
    } catch {}
  }, [colorKey, trackId, volume, focusLabel, completedSessions]);

  // Countdown interval
  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setIsActive(false);
          setIsRinging(true);
          setWidgetVisible(true);
          setCompletedSessions((c) => c + 1);
          timerAudio.startLoop(trackId, volume);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isActive, trackId, volume]);

  const stopRinging = useCallback(() => {
    timerAudio.stop();
    setIsRinging(false);
  }, []);

  const toggleTimer = useCallback(() => {
    if (isRinging) {
      stopRinging();
      setSeconds(totalSeconds);
      setHasStarted(false);
      return;
    }
    if (seconds === 0) {
      setSeconds(totalSeconds);
    }
    setHasStarted(true);
    setWidgetVisible(true);
    setIsActive((prev) => !prev);
  }, [isRinging, seconds, totalSeconds, stopRinging]);

  const startPreset = useCallback(
    (minutes: number, newMode: "focus" | "break" | "custom") => {
      stopRinging();
      setIsActive(false);
      setHasStarted(false);
      setMode(newMode);
      const nextSec = Math.max(10, Math.round(minutes * 60));
      setTotalSeconds(nextSec);
      setSeconds(nextSec);
    },
    [stopRinging]
  );

  const resetTimer = useCallback(() => {
    stopRinging();
    setIsActive(false);
    setHasStarted(false);
    setSeconds(totalSeconds);
  }, [stopRinging, totalSeconds]);

  return (
    <TimerContext.Provider
      value={{
        seconds,
        totalSeconds,
        isActive,
        isRinging,
        hasStarted,
        mode,
        focusLabel,
        colorKey,
        trackId,
        volume,
        completedSessions,
        widgetVisible,
        setFocusLabel,
        setColorKey,
        setTrackId,
        setVolume,
        setWidgetVisible,
        toggleTimer,
        startPreset,
        resetTimer,
        stopRinging,
      }}
    >
      <style jsx global>{`
        @keyframes sumiosTimerGradientShift {
          0% {
            background-position: 0% 50%;
          }
          50% {
            background-position: 100% 50%;
          }
          100% {
            background-position: 0% 50%;
          }
        }
      `}</style>
      {children}
      <FloatingTimerWidget />
    </TimerContext.Provider>
  );
};

// ─── Floating Draggable & Resizable Pop-up Widget ────────────────────────────
const FloatingTimerWidget: React.FC = () => {
  const pathname = usePathname();
  const {
    seconds,
    totalSeconds,
    isActive,
    isRinging,
    hasStarted,
    focusLabel,
    colorKey,
    widgetVisible,
    setWidgetVisible,
    toggleTimer,
    resetTimer,
    stopRinging,
  } = useTimer();

  const [pos, setPos] = useState({ x: 24, y: 24 }); // offset from bottom-right initially or top-left
  const [hasInitPos, setHasInitPos] = useState(false);
  const [size, setSize] = useState({ w: 260, h: 146 });

  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizingRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedPos = localStorage.getItem("@sumios:timer-widget-pos");
      const savedSize = localStorage.getItem("@sumios:timer-widget-size");
      if (savedPos) {
        const p = JSON.parse(savedPos);
        if (typeof p.x === "number" && typeof p.y === "number") {
          setPos({
            x: Math.min(Math.max(12, p.x), window.innerWidth - 220),
            y: Math.min(Math.max(12, p.y), window.innerHeight - 120),
          });
          setHasInitPos(true);
        }
      }
      if (savedSize) {
        const s = JSON.parse(savedSize);
        if (typeof s.w === "number" && typeof s.h === "number") {
          setSize({
            w: Math.min(Math.max(210, s.w), 440),
            h: Math.min(Math.max(115, s.h), 280),
          });
        }
      }
    } catch {}
    if (!hasInitPos) {
      setPos({
        x: Math.max(16, window.innerWidth - 290),
        y: Math.max(16, window.innerHeight - 175),
      });
      setHasInitPos(true);
    }
  }, [hasInitPos]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingRef.current) {
        const dx = e.clientX - draggingRef.current.startX;
        const dy = e.clientY - draggingRef.current.startY;
        const nextX = Math.min(Math.max(8, draggingRef.current.origX + dx), window.innerWidth - size.w - 8);
        const nextY = Math.min(Math.max(8, draggingRef.current.origY + dy), window.innerHeight - size.h - 8);
        setPos({ x: nextX, y: nextY });
      }
      if (resizingRef.current) {
        const dx = e.clientX - resizingRef.current.startX;
        const dy = e.clientY - resizingRef.current.startY;
        const nextW = Math.min(Math.max(210, resizingRef.current.origW + dx), 440);
        const nextH = Math.min(Math.max(118, resizingRef.current.origH + dy), 280);
        setSize({ w: nextW, h: nextH });
      }
    };

    const onUp = () => {
      if (draggingRef.current) {
        draggingRef.current = null;
        try {
          localStorage.setItem("@sumios:timer-widget-pos", JSON.stringify(pos));
        } catch {}
      }
      if (resizingRef.current) {
        resizingRef.current = null;
        try {
          localStorage.setItem("@sumios:timer-widget-size", JSON.stringify(size));
        } catch {}
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [pos, size]);

  // Show floating widget on other pages whenever timer is active, ringing, or started & visible
  const shouldShow =
    pathname !== "/timer" && widgetVisible && (isActive || isRinging || hasStarted);

  if (!shouldShow) return null;

  const theme = TIMER_THEMES[colorKey] || TIMER_THEMES.lavender;
  const progressPct =
    totalSeconds > 0 ? Math.round(((totalSeconds - seconds) / totalSeconds) * 100) : 0;
  const clockFontSize = Math.round(Math.min(48, Math.max(24, size.w * 0.145)));

  return (
    <div
      style={{
        left: pos.x,
        top: pos.y,
        width: size.w,
        height: size.h,
        ...(isRinging
          ? {
              backgroundImage: `linear-gradient(135deg, ${theme.darker} 0%, ${theme.base} 50%, ${theme.lighter} 100%)`,
              backgroundSize: "240% 240%",
              animation: "sumiosTimerGradientShift 2.2s ease-in-out infinite",
            }
          : {}),
      }}
      className={`fixed z-[9990] rounded-[24px] shadow-2xl border flex flex-col justify-between p-3.5 select-none transition-shadow ${
        isRinging
          ? "text-white border-white/30"
          : "bg-white/95 backdrop-blur-xl text-[#18181b] border-[#eef0f6]"
      }`}
    >
      {/* Drag Handle Header */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          draggingRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal
            className={`w-3.5 h-3.5 shrink-0 ${isRinging ? "text-white/80" : "text-[#94a3b8]"}`}
          />
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: isRinging ? "#ffffff" : theme.base }}
          />
          <span className="text-[11px] font-bold truncate">
            {isRinging ? "Tempo finalizado!" : focusLabel || "Temporizador"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0" onMouseDown={(e) => e.stopPropagation()}>
          <Link
            href="/timer"
            title="Abrir Temporizador"
            className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
              isRinging
                ? "hover:bg-white/20 text-white"
                : "hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b]"
            }`}
          >
            <Maximize2 className="w-3 h-3" />
          </Link>
          {!isRinging && (
            <button
              type="button"
              onClick={() => setWidgetVisible(false)}
              title="Ocultar flutuante"
              className="w-6 h-6 rounded-full hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Clock Display */}
      <div className="flex items-center justify-between gap-2 my-auto">
        <div
          style={{ fontSize: clockFontSize, color: isRinging ? "#ffffff" : theme.base }}
          className="font-display font-black tracking-tighter leading-none"
        >
          {formatTimerClock(seconds)}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isRinging ? (
            <button
              type="button"
              onClick={stopRinging}
              className="px-3 py-1.5 rounded-full bg-white text-[#18181b] font-extrabold text-[11px] flex items-center gap-1 shadow-md hover:scale-105 transition-transform cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Parar</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleTimer}
                style={{ backgroundColor: theme.base }}
                className="w-8 h-8 rounded-full text-white flex items-center justify-center shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
                title={isActive ? "Pausar" : "Retomar"}
              >
                {isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={resetTimer}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] flex items-center justify-center cursor-pointer"
                title="Reiniciar"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div
        className={`w-full h-1.5 rounded-full overflow-hidden ${
          isRinging ? "bg-white/25" : "bg-[#f1f5f9]"
        }`}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${isRinging ? 100 : progressPct}%`,
            backgroundColor: isRinging ? "#ffffff" : theme.base,
          }}
        />
      </div>

      {/* Bottom-right resize handle */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          resizingRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origW: size.w,
            origH: size.h,
          };
        }}
        title="Arraste para redimensionar"
        className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end opacity-50 hover:opacity-100"
      >
        <span
          className={`w-2 h-2 rounded-br-sm border-r-2 border-b-2 ${
            isRinging ? "border-white" : "border-[#94a3b8]"
          }`}
        />
      </div>
    </div>
  );
};
