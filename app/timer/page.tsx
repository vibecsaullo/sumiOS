"use client";

import React, { useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  Palette,
  Check,
  Flame,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useTimer,
  TIMER_THEMES,
  TimerColorKey,
  formatTimerClock,
} from "@/components/timer/timer-context";
import { TIMER_TRACKS, timerAudio } from "@/lib/timer-audio";

export default function TimerPage() {
  const {
    seconds,
    totalSeconds,
    isActive,
    isRinging,
    mode,
    focusLabel,
    colorKey,
    trackId,
    volume,
    completedSessions,
    setFocusLabel,
    setColorKey,
    setTrackId,
    setVolume,
    toggleTimer,
    startPreset,
    resetTimer,
    stopRinging,
  } = useTimer();

  const [customMinutes, setCustomMinutes] = useState("30");
  const theme = TIMER_THEMES[colorKey] || TIMER_THEMES.lavender;
  const progressPct =
    totalSeconds > 0 ? Math.round(((totalSeconds - seconds) / totalSeconds) * 100) : 0;

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(1, Math.min(240, parseInt(customMinutes, 10) || 25));
    startPreset(mins, "custom");
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            FOCO & PRODUTIVIDADE
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
            Temporizador Solo
          </h1>
          <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
            Continue trabalhando em qualquer aba com o pop-up flutuante arrastável.
          </p>
        </div>

        <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#eef0f6] shadow-2xs text-xs font-bold text-[#18181b]">
          <Flame className="w-4 h-4 text-[#ff6b3d]" />
          <span>{completedSessions} {completedSessions === 1 ? "sessão concluída" : "sessões concluídas"}</span>
        </div>
      </div>

      {/* Main Grid: Clock Left + Settings & Music Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Presets + Main Clock Card */}
        <div className="lg:col-span-7 flex flex-col items-center space-y-6">
          {/* Mode selector pills */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 p-1.5 bg-white border border-[#eef0f6] rounded-full shadow-sm">
            {[
              { label: "Sprint (15m)", mins: 15, m: "custom" as const },
              { label: "Foco (25m)", mins: 25, m: "focus" as const },
              { label: "Deep Work (45m)", mins: 45, m: "custom" as const },
              { label: "Descanso (5m)", mins: 5, m: "break" as const },
            ].map((p) => {
              const isSelected = totalSeconds === p.mins * 60 && mode === p.m;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => startPreset(p.mins, p.m)}
                  style={isSelected ? { backgroundColor: theme.base } : undefined}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    isSelected
                      ? "text-white shadow-sm"
                      : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Big Display Clock with Ringing Gradient Animation */}
          <div
            style={
              isRinging
                ? {
                    backgroundImage: `linear-gradient(135deg, ${theme.darker} 0%, ${theme.base} 50%, ${theme.lighter} 100%)`,
                    backgroundSize: "240% 240%",
                    animation: "sumiosTimerGradientShift 2.2s ease-in-out infinite",
                  }
                : undefined
            }
            className={`w-full rounded-[32px] p-10 sm:p-14 border shadow-sm flex flex-col items-center justify-center text-center transition-all ${
              isRinging
                ? "text-white border-white/30 shadow-2xl"
                : "bg-white border-[#eef0f6] text-[#18181b]"
            }`}
          >
            <span
              style={!isRinging ? { backgroundColor: theme.pastelBg, color: theme.pastelText } : undefined}
              className={`px-3.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider mb-4 ${
                isRinging ? "bg-white/20 text-white" : ""
              }`}
            >
              {isRinging
                ? "Tempo finalizado — Tocando música!"
                : focusLabel || "Bloco de Foco"}
            </span>

            <div
              style={{ color: isRinging ? "#ffffff" : theme.base }}
              className="font-display text-7xl sm:text-8xl font-black tracking-tighter leading-none"
            >
              {formatTimerClock(seconds)}
            </div>

            {/* Progress Bar */}
            <div
              className={`w-full max-w-sm h-2 rounded-full overflow-hidden mt-6 ${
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

            <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
              {isRinging ? (
                <button
                  type="button"
                  onClick={stopRinging}
                  className="px-7 py-3.5 rounded-full bg-white text-[#18181b] font-extrabold text-sm flex items-center gap-2 shadow-xl hover:scale-105 transition-transform cursor-pointer"
                >
                  <VolumeX className="w-5 h-5" />
                  <span>Parar música</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={toggleTimer}
                    style={{ backgroundColor: theme.base }}
                    className="px-7 py-3.5 rounded-full text-white font-bold text-sm flex items-center gap-2 shadow-md hover:opacity-95 active:scale-95 transition-all cursor-pointer"
                  >
                    {isActive ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    <span>{isActive ? "Pausar" : "Começar foco"}</span>
                  </button>

                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={resetTimer}
                    icon={<RotateCcw className="w-4 h-4" />}
                  >
                    Reiniciar
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Custom Minutes Form */}
          <form
            onSubmit={handleApplyCustom}
            className="flex items-center gap-2 bg-white border border-[#eef0f6] rounded-full px-4 py-2 shadow-2xs"
          >
            <span className="text-xs font-bold text-[#64748b] pl-1">Tempo personalizado:</span>
            <input
              type="number"
              min="1"
              max="240"
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className="w-16 bg-[#f8f9fc] border border-[#eef0f6] rounded-full px-3 py-1 text-xs font-bold text-center text-[#18181b] outline-none"
            />
            <span className="text-xs text-[#64748b] font-semibold">min</span>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-full bg-[#f1effe] hover:bg-[#e5e0fe] text-[#6c63ff] text-xs font-bold cursor-pointer"
            >
              Aplicar
            </button>
          </form>
        </div>

        {/* Right: Personalização (Nome, Cor & Lista de Músicas) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Card 1: Nome do Foco & Cor */}
          <div className="bg-white border border-[#eef0f6] rounded-[26px] p-5 sm:p-6 shadow-sm space-y-5">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                O que você está fazendo agora?
              </label>
              <input
                type="text"
                value={focusLabel}
                onChange={(e) => setFocusLabel(e.target.value)}
                placeholder="ex: Redesign SumiOS, Proposta cliente..."
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-2.5">
                <Palette className="w-3.5 h-3.5 text-[#6c63ff]" />
                <span>Cor do Temporizador (anima em gradiente ao tocar)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {(Object.keys(TIMER_THEMES) as TimerColorKey[]).map((key) => {
                  const t = TIMER_THEMES[key];
                  const isSel = colorKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setColorKey(key)}
                      title={t.name}
                      style={{
                        background: `linear-gradient(135deg, ${t.darker}, ${t.base}, ${t.lighter})`,
                      }}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                        isSel ? "ring-2 ring-offset-2 ring-[#18181b] scale-110" : "hover:scale-105"
                      }`}
                    >
                      {isSel && <Check className="w-4 h-4 text-white" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Card 2: Lista de Músicas */}
          <div className="bg-white border border-[#eef0f6] rounded-[26px] p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
                  <Music className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#18181b]">
                    Música ao finalizar
                  </h3>
                  <p className="text-[11px] text-[#64748b]">
                    Escolha o toque e teste o som
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-[#64748b]" />
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-16 accent-[#6c63ff] cursor-pointer"
                />
              </div>
            </div>

            <div className="space-y-2">
              {TIMER_TRACKS.map((track) => {
                const isSel = trackId === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() => setTrackId(track.id)}
                    className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-all cursor-pointer ${
                      isSel
                        ? "bg-[#f1effe]/70 border-[#6c63ff]/40"
                        : "bg-[#f8f9fc] border-[#eef0f6] hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          isSel
                            ? "bg-[#6c63ff] text-white"
                            : "border border-[#cbd5e1] bg-white"
                        }`}
                      >
                        {isSel && <Check className="w-3 h-3" strokeWidth={3} />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#18181b] truncate">
                          {track.name}
                        </p>
                        <p className="text-[11px] text-[#64748b] truncate">
                          {track.description}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTrackId(track.id);
                        timerAudio.previewTrack(track.id, volume);
                      }}
                      className="px-3 py-1 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[11px] font-bold text-[#475569] hover:text-[#6c63ff] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>Testar</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
