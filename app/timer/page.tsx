"use client";

import React, { useState, useEffect } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DarkCard } from "@/components/ui/dark-card";

export default function TimerPage() {
  const [seconds, setSeconds] = useState(25 * 60);
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<"focus" | "break">("focus");

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isActive && seconds > 0) {
      interval = setInterval(() => {
        setSeconds((s) => s - 1);
      }, 1000);
    } else if (seconds === 0) {
      setIsActive(false);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isActive, seconds]);

  const toggleTimer = () => setIsActive(!isActive);

  const resetTimer = (newMode: "focus" | "break") => {
    setIsActive(false);
    setMode(newMode);
    setSeconds(newMode === "focus" ? 25 * 60 : 5 * 60);
  };

  const formatTime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const remainingSecs = sec % 60;
    return `${mins.toString().padStart(2, "0")}:${remainingSecs
      .toString()
      .padStart(2, "0")}`;
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            FOCO & PRODUTIVIDADE
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Temporizador Solo
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
            Blocos de foco profundo para produzir sem distrações.
          </p>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center pt-8">
        {/* Mode selector pills */}
        <div className="flex items-center gap-1.5 p-1.5 bg-white border border-[#eef0f6] rounded-full shadow-sm mb-8">
          <button
            type="button"
            onClick={() => resetTimer("focus")}
            className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
              mode === "focus"
                ? "bg-[#6c63ff] text-white shadow-sm"
                : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
            }`}
          >
            Foco Profundo (25m)
          </button>
          <button
            type="button"
            onClick={() => resetTimer("break")}
            className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
              mode === "break"
                ? "bg-[#6c63ff] text-white shadow-sm"
                : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
            }`}
          >
            Descanso (5m)
          </button>
        </div>

        {/* Big Display Clock */}
        <DarkCard
          variant="container"
          className="p-12 sm:p-16 flex flex-col items-center justify-center text-center max-w-lg w-full"
        >
          <div className="font-display text-7xl sm:text-8xl font-black text-[#18181b] tracking-tighter">
            {formatTime(seconds)}
          </div>
          <p className="text-xs text-[#64748b] mt-3 uppercase tracking-widest font-bold">
            {mode === "focus" ? "Em estado de fluxo" : "Hora de respirar e beber água"}
          </p>

          <div className="flex items-center gap-3 mt-8">
            <Button
              variant="primary"
              size="lg"
              onClick={toggleTimer}
              icon={
                isActive ? (
                  <Pause className="w-5 h-5 text-white" />
                ) : (
                  <Play className="w-5 h-5 text-white" />
                )
              }
            >
              {isActive ? "Pausar" : "Começar foco"}
            </Button>

            <Button
              variant="secondary"
              size="lg"
              onClick={() => resetTimer(mode)}
              icon={<RotateCcw className="w-5 h-5" />}
            >
              Reiniciar
            </Button>
          </div>
        </DarkCard>
      </div>
    </div>
  );
}
