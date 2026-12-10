"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar as CalendarIcon, ArrowUpRight, CheckCircle2 } from "lucide-react";
import type { CalendarEvent } from "@/components/calendario/types";
import { getEventLocalRange, toLocalDateKey } from "@/lib/calendar/layout";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchSharedWhatsAppStatus,
  subscribeWhatsAppStatus,
} from "@/lib/whatsapp/status-store";

const MONTHS_CAP = [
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

const MONTHS_SHORT_UPPER = [
  "JAN",
  "FEV",
  "MAR",
  "ABR",
  "MAI",
  "JUN",
  "JUL",
  "AGO",
  "SET",
  "OUT",
  "NOV",
  "DEZ",
];

const WEEKDAYS_UPPER = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

function formatTimeHm(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatRelativePin(start: Date, end: Date, now: Date): string {
  const nowMs = now.getTime();
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (nowMs >= endMs) return "atrasado";
  if (nowMs >= startMs && nowMs < endMs) return "agora";
  const diffMin = Math.max(0, Math.round((startMs - nowMs) / 60000));
  if (diffMin < 60) return `em ${diffMin}min`;
  const diffH = Math.floor(diffMin / 60);
  return `em ${diffH}h`;
}

export const DynamicCalendarPill: React.FC = () => {
  const pathname = usePathname();
  const { profile, activeOrganizationId } = useAuthProfile();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [whatsappUnread, setWhatsappUnread] = useState<number>(0);
  const [now, setNow] = useState<Date>(() => new Date());

  const loadTodayEvents = useCallback(async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setHours(23, 59, 59, 999);

    let loaded: CalendarEvent[] = [];
    try {
      const qs = new URLSearchParams({
        start: start.toISOString(),
        end: end.toISOString(),
      });
      const res = await fetch(`/api/calendar/events?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.events)) loaded = data.events;
      }
    } catch {}

    try {
      const raw = localStorage.getItem("@sumios:calendar-events-v2");
      if (raw) {
        const local: CalendarEvent[] = JSON.parse(raw);
        const ids = new Set(loaded.map((e) => e.id));
        for (const ev of local) {
          if (!ids.has(ev.id)) loaded.push(ev);
        }
      }
    } catch {}

    setEvents(loaded);
  }, []);

  const loadWhatsappUnread = useCallback(async (force = false) => {
    if (typeof document !== "undefined" && document.hidden) return;
    const st = await fetchSharedWhatsAppStatus(force);
    if (st) {
      setWhatsappUnread(Number(st.unreadTotal) || 0);
    }
  }, []);

  useEffect(() => {
    const unsubStatus = subscribeWhatsAppStatus((st) => {
      setWhatsappUnread(Number(st.unreadTotal) || 0);
    });
    void loadTodayEvents();
    void loadWhatsappUnread();

    const eventsTimer = setInterval(() => {
      void loadTodayEvents();
    }, 15000);
    const wppTimer = setInterval(() => {
      void loadWhatsappUnread();
    }, 15000);
    const clockTimer = setInterval(() => {
      setNow(new Date());
    }, 15000);

    const onCustomRefresh = () => {
      setNow(new Date());
      void loadTodayEvents();
    };
    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      setNow(new Date());
      void loadTodayEvents();
      void loadWhatsappUnread();
    };
    window.addEventListener("sumios:calendar-updated", onCustomRefresh);
    window.addEventListener("storage", onCustomRefresh);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    // Realtime para mensagens do WhatsApp e eventos do calendário isolado por workspace
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    if (activeOrganizationId) {
      try {
        const supabase = createSupabaseBrowserClient();
        const orgFilter = `organization_id=eq.${activeOrganizationId}`;
        channel = supabase
          .channel(`dynamic-pill-realtime-${activeOrganizationId}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "whatsapp_chats", filter: orgFilter },
            () => {
              void loadWhatsappUnread();
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "calendar_events", filter: orgFilter },
            () => {
              void loadTodayEvents();
            }
          )
          .subscribe();
      } catch {}
    }

    const handleCompleteCurrent = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentEvent?.ev?.id) return;
    const id = currentEvent.ev.id;
    setEvents((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status: "completed", completed: true } : item
      )
    );
    try {
      await fetch(`/api/calendar/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
    } catch {}
  };

      return () => {
        unsubStatus();
        clearInterval(eventsTimer);
        clearInterval(wppTimer);
        clearInterval(clockTimer);
        window.removeEventListener("sumios:calendar-updated", onCustomRefresh);
        window.removeEventListener("storage", onCustomRefresh);
        window.removeEventListener("focus", onFocusOrVisible);
        document.removeEventListener("visibilitychange", onFocusOrVisible);
        if (channel) {
          try {
            const supabase = createSupabaseBrowserClient();
            void supabase.removeChannel(channel);
          } catch {}
        }
      };
    }, [loadTodayEvents, loadWhatsappUnread, activeOrganizationId]);

  const { currentEvent, nextEvent, upcomingCount } = useMemo(() => {
    const nowMs = now.getTime();
    const todayKey = toLocalDateKey(now);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const endOfTodayMs = endOfToday.getTime();

    const validToday = events
      .filter(
        (ev) =>
          ev.kind !== "block" &&
          ev.status !== "cancelled" &&
          ev.status !== "no_show" &&
          ev.status !== "completed"
      )
      .map((ev) => ({ ev, range: getEventLocalRange(ev) }))
      .filter(
        ({ range }) =>
          (toLocalDateKey(range.start) === todayKey ||
            (range.start.getTime() <= endOfTodayMs && range.end.getTime() > nowMs)) &&
          range.end.getTime() > nowMs &&
          range.start.getTime() <= endOfTodayMs
      )
      .sort((a, b) => a.range.start.getTime() - b.range.start.getTime());

    return {
      currentEvent: validToday[0] || null,
      nextEvent: validToday[1] || validToday[0] || null,
      upcomingCount: validToday.length,
    };
  }, [events, now]);

  const todayLabel = `${String(now.getDate()).padStart(2, "0")} ${
    MONTHS_CAP[now.getMonth()]
  }`;
  const clockLabel = formatTimeHm(now);
  const weekdayShort = WEEKDAYS_UPPER[now.getDay()];
  const dateMonthShort = `${String(now.getDate()).padStart(2, "0")} ${
    MONTHS_SHORT_UPPER[now.getMonth()]
  }`;

  const currentAvatar =
    currentEvent?.ev.owner_avatar || profile?.avatar_url || null;
  const currentInitial = (
    currentEvent?.ev.owner_name ||
    profile?.full_name ||
    "S"
  )
    .charAt(0)
    .toUpperCase();

  const nextAvatar =
    nextEvent?.ev.owner_avatar || profile?.avatar_url || null;
  const nextInitial = (
    nextEvent?.ev.owner_name ||
    profile?.full_name ||
    "S"
  )
    .charAt(0)
    .toUpperCase();

  const meetHref =
    currentEvent?.ev.meetingLink ||
    (currentEvent?.ev as any)?.meeting_link ||
    nextEvent?.ev.meetingLink ||
    (nextEvent?.ev as any)?.meeting_link ||
    "https://meet.google.com";

  const handleCompleteCurrent = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentEvent?.ev?.id) return;
    const id = currentEvent.ev.id;
    setEvents((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status: "completed", completed: true } : item
      )
    );
    try {
      await fetch(`/api/calendar/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
    } catch {}
  };

  return (
    <div
      className="flex items-center gap-2 sm:gap-3 bg-[#14151a] border border-white/10 rounded-full pl-3.5 sm:pl-5 pr-2 py-1.5 w-full lg:w-auto lg:max-w-[calc(100vw-380px)] overflow-x-auto no-scrollbar"
      aria-label="Resumo dinâmico de eventos"
    >
      {currentEvent ? (
        <>
          {/* Título + Data atual */}
          <span className="text-[13px] font-semibold text-white whitespace-nowrap shrink-0">
            Seus eventos
          </span>

          <div className="flex items-center gap-1.5 bg-white/[0.06] border border-white/15 rounded-full px-3 py-1.5 text-[11.5px] font-medium text-white/90 whitespace-nowrap shrink-0">
            <CalendarIcon className="w-3.5 h-3.5 text-white/70 shrink-0" />
            <span>{todayLabel}</span>
          </div>

          {/* Cápsula Roxa Interna (Eventos do Dia) */}
          <div className="flex items-center gap-2.5 bg-[#5b4bff] rounded-full pl-1.5 pr-3.5 py-1 text-[#14151a] min-w-0">
            {/* Avatar do evento atual + Indicador de hora atual ("em Xmin") */}
            <div className="relative flex items-center shrink-0">
              <span className="w-8 h-8 rounded-full ring-2 ring-[#22c55e] bg-white/25 overflow-hidden flex items-center justify-center text-xs font-extrabold text-white">
                {currentAvatar ? (
                  <img
                    src={currentAvatar}
                    alt={currentEvent.ev.owner_name || "Responsável"}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  currentInitial
                )}
              </span>

              <div className="flex flex-col items-center -ml-1.5 mr-0.5 pointer-events-none">
                <span className="px-1.5 py-0.5 rounded-full bg-[#14151a] text-white text-[9px] font-bold leading-none whitespace-nowrap">
                  {formatRelativePin(
                    currentEvent.range.start,
                    currentEvent.range.end,
                    now
                  )}
                </span>
                <span className="w-[1.5px] h-2 bg-[#14151a]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#14151a]" />
              </div>
            </div>

            {/* Nome do evento atual + Botão ↗ para abrir o evento */}
            <span
              className="text-xs font-semibold text-[#14151a] truncate max-w-[135px]"
              title={currentEvent.ev.title}
            >
              {currentEvent.ev.title}
            </span>

            <button
              type="button"
              onClick={handleCompleteCurrent}
              title="Concluir evento em 1 clique"
              className="w-7 h-7 rounded-full border border-black/20 hover:bg-black/15 flex items-center justify-center text-[#14151a] transition-colors shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2.2} />
            </button>

            <Link
              href={`/calendario?eventId=${encodeURIComponent(currentEvent.ev.id)}`}
              title="Abrir evento atual no calendário"
              className="w-7 h-7 rounded-full border border-black/20 hover:bg-black/10 flex items-center justify-center text-[#14151a] transition-colors shrink-0"
            >
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2.2} />
            </Link>

            {whatsappUnread > 0 && (
              <Link
                href="/whatsapp"
                className="flex items-center gap-1 bg-[#14151a] text-white rounded-full px-2 py-0.5 text-[10px] font-extrabold shrink-0"
                title={`${whatsappUnread} mensagens no WhatsApp`}
              >
                <span>WPP</span>
                <span className="px-1.5 rounded-full bg-[#ef4444] text-white">{whatsappUnread}</span>
              </Link>
            )}

            <span className="w-px h-5 bg-black/15 shrink-0" />

            {/* Evento mais próximo (Horário + Avatares) */}
            {nextEvent && (
              <Link
                href={`/calendario?eventId=${encodeURIComponent(nextEvent.ev.id)}`}
                title={`Próximo: ${nextEvent.ev.title}`}
                className="flex items-center gap-2 shrink-0 hover:opacity-85 transition-opacity"
              >
                <span className="text-xs font-semibold text-[#14151a] tabular-nums whitespace-nowrap">
                  {formatTimeHm(nextEvent.range.start)}
                </span>
                <span className="flex items-center -space-x-1.5 bg-white/25 rounded-full p-0.5 pr-2">
                  <span className="w-6 h-6 rounded-full ring-1.5 ring-white bg-white/30 overflow-hidden flex items-center justify-center text-[9px] font-extrabold text-[#14151a]">
                    {nextAvatar ? (
                      <img
                        src={nextAvatar}
                        alt={nextEvent.ev.owner_name || "Responsável"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      nextInitial
                    )}
                  </span>
                </span>
              </Link>
            )}

            {/* Botão Google Meet */}
            <a
              href={meetHref}
              target="_blank"
              rel="noreferrer"
              title="Abrir Google Meet"
              className="w-9 h-6 rounded-full bg-[#eef2ff] hover:bg-white flex items-center justify-center transition-colors shrink-0"
            >
              <img
                src="/images/google-meet.webp"
                alt="Google Meet"
                className="w-4 h-4 object-contain"
              />
            </a>

            <span className="w-px h-5 bg-black/15 shrink-0" />

            {/* Quantidade de próximos eventos do dia */}
            <Link
              href="/calendario"
              className="text-xs font-semibold text-[#14151a] hover:underline whitespace-nowrap shrink-0"
            >
              {upcomingCount} {upcomingCount === 1 ? "próximo..." : "próximos..."}
            </Link>
          </div>
        </>
      ) : (
        <>
          {/* Estado sem eventos hoje */}
          <span className="text-[13px] font-semibold text-white whitespace-nowrap shrink-0">
            Nenhum evento hoje
          </span>

          {/* Mensagens no WhatsApp em tempo real */}
          <Link
            href="/whatsapp"
            className="flex items-center gap-2 text-[11.5px] font-medium text-white/80 hover:text-white transition-colors whitespace-nowrap px-2 shrink-0"
            title="Abrir WhatsApp"
          >
            {whatsappUnread > 0 ? (
              <>
                <span>você tem {whatsappUnread} mensagens no whatsapp</span>
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#ef4444] text-white text-[10px] font-extrabold flex items-center justify-center">
                  {whatsappUnread}
                </span>
              </>
            ) : (
              <span className="text-white/55">tudo em dia</span>
            )}
          </Link>

          {/* Cápsula Roxa: Hora + Dia + Data/Mês + Google Meet */}
          <div className="flex items-center gap-2 bg-[#5b4bff] rounded-full pl-3.5 pr-2 py-1 text-white shrink-0">
            <span className="type-mono text-[13px] font-medium whitespace-nowrap">
              {clockLabel}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#14151a] text-white text-[10.5px] font-extrabold tracking-wide uppercase whitespace-nowrap">
              {weekdayShort}
            </span>
            <span className="text-[12.5px] font-bold uppercase whitespace-nowrap">
              {dateMonthShort}
            </span>

            <span className="w-px h-5 bg-white/25 mx-0.5 shrink-0" />

            <a
              href="https://meet.google.com"
              target="_blank"
              rel="noreferrer"
              title="Abrir Google Meet"
              className="w-9 h-6 rounded-full bg-[#eef2ff] hover:bg-white flex items-center justify-center transition-colors shrink-0"
            >
              <img
                src="/images/google-meet.webp"
                alt="Google Meet"
                className="w-4 h-4 object-contain"
              />
            </a>
          </div>
        </>
      )}

      {/* Botão ↗ da aba Calendário */}
      <Link
        href="/calendario"
        title="Ir para o Calendário"
        aria-label="Ir para o Calendário"
        className="w-8 h-8 rounded-full border border-white/20 hover:bg-white/10 text-white flex items-center justify-center transition-colors shrink-0"
      >
        <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
      </Link>
    </div>
  );
};
