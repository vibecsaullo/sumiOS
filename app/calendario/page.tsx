"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Plus,
  Clock,
  Users,
  FilterX,
  Ban,
  CheckCircle2,
  Loader2,
  ListChecks,
  AlertTriangle,
  X,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PillDropdown } from "@/components/ui/dropdown";
const EventModal = dynamic(
  () => import("@/components/calendario/event-modal").then((m) => m.EventModal),
  { ssr: false }
);
const EventDetailDrawer = dynamic(
  () => import("@/components/calendario/event-detail-drawer").then((m) => m.EventDetailDrawer),
  { ssr: false }
);
const WaitlistDrawer = dynamic(
  () => import("@/components/calendario/waitlist-drawer").then((m) => m.WaitlistDrawer),
  { ssr: false }
);
import {
  CALENDAR_TASK_PHASE_META,
  getCalendarStatusMeta,
  getCalendarTaskPhase,
  getCategoryIcon,
  getFlatCardTheme,
} from "@/components/calendario/status-config";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
const LeadModal = dynamic(
  () => import("@/components/leads/lead-modal").then((m) => m.LeadModal),
  { ssr: false }
);
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  AvailabilityRule,
  CalendarEvent,
  CalendarEventKind,
  CalendarEventStatus,
  CalendarViewMode,
  WaitlistItem,
} from "@/components/calendario/types";
import type { Column, Lead } from "@/components/leads/types";
import {
  CALENDAR_END_HOUR,
  CALENDAR_START_HOUR,
  computeCollisionLayout,
  getEventLocalRange,
  getVisibleWindowBounds,
  HOUR_HEIGHT_PX,
  isHourOutsideAvailability,
  toLocalDateKey,
} from "@/lib/calendar/layout";

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAYS_FULL = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

export default function CalendarioPage() {
  const { profile, activeOrganizationId } = useAuthProfile();
  const [isExpanded, setIsExpanded] = useState(false);
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [miniMonthDate, setMiniMonthDate] = useState<Date>(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [viewMode, setViewMode] = useState<CalendarViewMode>("week");
  const [showFiltersDrawer, setShowFiltersDrawer] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setViewMode("day");
    }
  }, []);

  // Filtros combináveis enviados ao servidor
  const [statusFilter, setStatusFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [leadFilter, setLeadFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Dados
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [availabilityRules, setAvailabilityRules] = useState<AvailabilityRule[]>([]);
  const [waitlistItems, setWaitlistItems] = useState<WaitlistItem[]>([]);
  const [crmLeads, setCrmLeads] = useState<Lead[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [showWaitlistDrawer, setShowWaitlistDrawer] = useState(false);

  // Modal de criação/edição & Drawer de detalhe
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [detailEvent, setDetailEvent] = useState<CalendarEvent | null>(null);
  const [selectedDateForNewEvent, setSelectedDateForNewEvent] = useState<string>(() =>
    toLocalDateKey(new Date())
  );
  const [defaultModalTime, setDefaultModalTime] = useState("10:00");
  const [defaultModalKind, setDefaultModalKind] = useState<CalendarEventKind>("appointment");
  const [conflictAlert, setConflictAlert] = useState<string | null>(null);
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [waitlistMatchAlert, setWaitlistMatchAlert] = useState<{
    freedStart: Date;
    suggestions: WaitlistItem[];
  } | null>(null);
  const [schedulingWaitlistId, setSchedulingWaitlistId] = useState<string | null>(null);
  const [crmColumns, setCrmColumns] = useState<Column[]>([]);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [leadToOpen, setLeadToOpen] = useState<Lead | null>(null);
  const draggedEventIdRef = React.useRef<string | null>(null);

  const windowBounds = useMemo(
    () => getVisibleWindowBounds(anchorDate, viewMode),
    [anchorDate, viewMode]
  );

  // Carregar Leads e Colunas do CRM
  useEffect(() => {
    const loadLeads = () => {
      try {
        const raw = localStorage.getItem("@sumios:leads-data-v2");
        if (raw) setCrmLeads(JSON.parse(raw));
        const rawCols = localStorage.getItem("@sumios:leads-columns-v2");
        if (rawCols) setCrmColumns(JSON.parse(rawCols));
      } catch {}
    };
    loadLeads();
    window.addEventListener("sumios:data-sync", loadLeads);
    return () => window.removeEventListener("sumios:data-sync", loadLeads);
  }, []);

  // Consulta por Janela Visível no servidor (+ fallback local para eventos legados)
  const fetchWindowedEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const qs = new URLSearchParams({
        start: windowBounds.startUtc,
        end: windowBounds.endUtc,
      });
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (ownerFilter !== "all") qs.set("ownerId", ownerFilter);
      if (leadFilter !== "all") qs.set("leadId", leadFilter);
      if (categoryFilter !== "all") qs.set("category", categoryFilter);

      const res = await fetch(`/api/calendar/events?${qs.toString()}`);
      let serverEvents: CalendarEvent[] = [];
      if (res.ok) {
        const data = await res.json();
        serverEvents = Array.isArray(data.events) ? data.events : [];
      }

      // Mesclar eventos locais (@sumios:calendar-events-v2) que ainda não estão no Postgres
      let localEvents: CalendarEvent[] = [];
      try {
        const raw = localStorage.getItem("@sumios:calendar-events-v2");
        const parsed: CalendarEvent[] = raw ? JSON.parse(raw) : [];
        const startMs = new Date(windowBounds.startUtc).getTime();
        const endMs = new Date(windowBounds.endUtc).getTime();
        const serverIds = new Set(serverEvents.map((e) => e.id));
        localEvents = parsed.filter((ev) => {
          if (serverIds.has(ev.id)) return false;
          const r = getEventLocalRange(ev);
          if (r.end.getTime() <= startMs || r.start.getTime() >= endMs) return false;
          const evStatus = ev.status || (ev.completed ? "completed" : "scheduled");
          if (statusFilter !== "all" && evStatus !== statusFilter) return false;
          if (categoryFilter !== "all" && (ev.category || ev.type) !== categoryFilter) return false;
          if (leadFilter !== "all" && ev.lead_id !== leadFilter) return false;
          return true;
        });
      } catch {}

      setEvents([...serverEvents, ...localEvents]);
    } catch {
      // Fallback total local em caso de offline
      try {
        const raw = localStorage.getItem("@sumios:calendar-events-v2");
        if (raw) setEvents(JSON.parse(raw));
      } catch {}
    } finally {
      setLoadingEvents(false);
    }
  }, [windowBounds.startUtc, windowBounds.endUtc, statusFilter, ownerFilter, leadFilter, categoryFilter]);

  useEffect(() => {
    void fetchWindowedEvents();
  }, [fetchWindowedEvents]);

  // Abrir automaticamente o evento quando vier da Dynamic Island (?eventId=...)
  useEffect(() => {
    if (typeof window === "undefined" || events.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetId = params.get("eventId");
    if (!targetId) return;
    const found = events.find((e) => e.id === targetId);
    if (found) {
      setDetailEvent(found);
      params.delete("eventId");
      const nextQs = params.toString();
      window.history.replaceState(
        {},
        "",
        nextQs ? `${window.location.pathname}?${nextQs}` : window.location.pathname
      );
    }
  }, [events]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("sumios:calendar-updated"));
    }
  }, [events]);

  useEffect(() => {
    if (!isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isEventModalOpen && !detailEvent && !showAvailabilityModal) {
        setIsExpanded(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isExpanded, isEventModalOpen, detailEvent, showAvailabilityModal]);

  const fetchWaitlist = useCallback(() => {
    fetch("/api/calendar/waitlist?status=waiting")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.items)) setWaitlistItems(d.items);
      })
      .catch(() => {});
  }, []);

  // Carregar regras de expediente e lista de espera
  useEffect(() => {
    const defaultRules: AvailabilityRule[] = [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
      day_of_week: dow,
      start_time: "08:00",
      end_time: "18:00",
      active: dow >= 1 && dow <= 5,
    }));

    try {
      const localRules = localStorage.getItem("@sumios:calendar-availability-v1");
      if (localRules) {
        const parsed = JSON.parse(localRules);
        if (Array.isArray(parsed) && parsed.length > 0) setAvailabilityRules(parsed);
        else setAvailabilityRules(defaultRules);
      } else {
        setAvailabilityRules(defaultRules);
      }
    } catch {
      setAvailabilityRules(defaultRules);
    }

    fetch("/api/calendar/availability")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.rules) && d.rules.length > 0) {
          setAvailabilityRules(d.rules);
        }
      })
      .catch(() => {});

    fetchWaitlist();
  }, [fetchWaitlist]);

  const handleSaveAvailability = async (nextRules: AvailabilityRule[]) => {
    setAvailabilityRules(nextRules);
    try {
      localStorage.setItem("@sumios:calendar-availability-v1", JSON.stringify(nextRules));
    } catch {}
    try {
      await fetch("/api/calendar/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: nextRules }),
      });
    } catch {}
    setShowAvailabilityModal(false);
  };

  // Supabase Realtime: atualiza a grade automaticamente quando outro usuário do mesmo workspace altera calendar_events
  useEffect(() => {
    if (!activeOrganizationId) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const supabase = createSupabaseBrowserClient();
      const channel = supabase
        .channel(`calendar-events-realtime-${activeOrganizationId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "calendar_events",
            filter: `organization_id=eq.${activeOrganizationId}`,
          },
          () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
              void fetchWindowedEvents();
            }, 250);
          }
        )
        .subscribe();

      return () => {
        if (timer) clearTimeout(timer);
        void supabase.removeChannel(channel);
      };
    } catch {
      return undefined;
    }
  }, [fetchWindowedEvents, activeOrganizationId]);

  // Navegação de período
  const handlePrevPeriod = () => {
    const next = new Date(anchorDate);
    if (viewMode === "day") next.setDate(next.getDate() - 1);
    else if (viewMode === "week") next.setDate(next.getDate() - 7);
    else next.setMonth(next.getMonth() - 1);
    setAnchorDate(next);
    setMiniMonthDate(new Date(next.getFullYear(), next.getMonth(), 1));
  };

  const handleNextPeriod = () => {
    const next = new Date(anchorDate);
    if (viewMode === "day") next.setDate(next.getDate() + 1);
    else if (viewMode === "week") next.setDate(next.getDate() + 7);
    else next.setMonth(next.getMonth() + 1);
    setAnchorDate(next);
    setMiniMonthDate(new Date(next.getFullYear(), next.getMonth(), 1));
  };

  const handleToday = () => {
    const today = new Date();
    setAnchorDate(today);
    setMiniMonthDate(new Date(today.getFullYear(), today.getMonth(), 1));
  };

  const handleClearFilters = () => {
    setStatusFilter("all");
    setOwnerFilter("all");
    setLeadFilter("all");
    setCategoryFilter("all");
  };

  // Salvar evento (tenta API com trava anti-conflito + sincroniza localStorage)
  const handleSaveEvent = async (
    eventData: Omit<CalendarEvent, "id"> & { id?: string }
  ) => {
    setConflictAlert(null);
    const startIso =
      eventData.start_at ||
      new Date(`${eventData.date}T${eventData.time || "09:00"}:00`).toISOString();
    const endIso =
      eventData.end_at ||
      new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString();

    try {
      const endpoint = eventData.id
        ? `/api/calendar/events/${eventData.id}`
        : "/api/calendar/events";
      const method = eventData.id ? "PATCH" : "POST";
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: eventData.title,
          description: eventData.notes || "",
          start_at: startIso,
          end_at: endIso,
          kind: eventData.kind || "appointment",
          status: eventData.status || "scheduled",
          client_name: eventData.clientName,
          category: eventData.category || "Reunião",
          owner_id: eventData.owner_id ?? profile?.id ?? undefined,
          owner_name: eventData.owner_name || profile?.full_name || "",
          lead_id: eventData.lead_id || null,
          total_sessions: eventData.total_sessions ?? null,
          recurrence: eventData.recurrence || "none",
          recurrence_count: eventData.recurrence_count,
          meeting_link: eventData.meetingLink || null,
        }),
      });
      if (res.ok) {
        if (schedulingWaitlistId) {
          await fetch("/api/calendar/waitlist", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: schedulingWaitlistId, status: "scheduled" }),
          }).catch(() => {});
          setSchedulingWaitlistId(null);
          fetchWaitlist();
        }
        await fetchWindowedEvents();
        return;
      }
      if (res.status === 409) {
        const err = await res.json().catch(() => null);
        setConflictAlert(err?.error || "Conflito de horário detectado no servidor.");
        return;
      }
    } catch {}

    // Fallback local
    try {
      const raw = localStorage.getItem("@sumios:calendar-events-v2");
      const list: CalendarEvent[] = raw ? JSON.parse(raw) : [];
      const nextEv: CalendarEvent = {
        ...eventData,
        id: eventData.id || `evt-${Date.now()}`,
        start_at: startIso,
        end_at: endIso,
        owner_id: eventData.owner_id ?? profile?.id ?? null,
        owner_name: eventData.owner_name || profile?.full_name || "Você",
        owner_avatar: eventData.owner_avatar ?? profile?.avatar_url ?? null,
        status: eventData.status || (eventData.completed ? "completed" : "scheduled"),
      };
      const updated = eventData.id
        ? list.map((e) => (e.id === eventData.id ? nextEv : e))
        : [nextEv, ...list];
      localStorage.setItem("@sumios:calendar-events-v2", JSON.stringify(updated));
      await fetchWindowedEvents();
    } catch {}
  };

  // Drag & Drop / Resize com Optimistic UI + Rollback automático em caso de conflito
  const handleMoveOrResizeEvent = useCallback(
    async (ev: CalendarEvent, nextStart: Date, nextEnd: Date) => {
      setConflictAlert(null);
      const prevEvents = events;
      const nextStartIso = nextStart.toISOString();
      const nextEndIso = nextEnd.toISOString();
      const nextDateKey = toLocalDateKey(nextStart);
      const nextTimeHm = `${String(nextStart.getHours()).padStart(2, "0")}:${String(
        nextStart.getMinutes()
      ).padStart(2, "0")}`;

      // Optimistic UI
      setEvents((cur) =>
        cur.map((item) =>
          item.id === ev.id
            ? {
                ...item,
                start_at: nextStartIso,
                end_at: nextEndIso,
                date: nextDateKey,
                time: nextTimeHm,
              }
            : item
        )
      );

      try {
        const res = await fetch(`/api/calendar/events/${ev.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            start_at: nextStartIso,
            end_at: nextEndIso,
          }),
        });
        if (res.ok) {
          await fetchWindowedEvents();
          return;
        }
        if (res.status === 409 || res.status >= 400) {
          const err = await res.json().catch(() => null);
          if (res.status === 409) {
            setEvents(prevEvents);
            setConflictAlert(
              err?.error || "Conflito de horário: movimento revertido."
            );
            return;
          }
        }
      } catch {}

      // Atualizar fallback local se o evento for apenas local
      try {
        const raw = localStorage.getItem("@sumios:calendar-events-v2");
        if (raw) {
          const list: CalendarEvent[] = JSON.parse(raw);
          if (list.some((x) => x.id === ev.id)) {
            const updated = list.map((x) =>
              x.id === ev.id
                ? { ...x, start_at: nextStartIso, end_at: nextEndIso, date: nextDateKey, time: nextTimeHm }
                : x
            );
            localStorage.setItem("@sumios:calendar-events-v2", JSON.stringify(updated));
            return;
          }
        }
      } catch {}
    },
    [events, fetchWindowedEvents]
  );

  const handleStatusChange = useCallback(
    async (ev: CalendarEvent, nextStatus: CalendarEventStatus) => {
      setConflictAlert(null);
      const prevEvents = events;
      setEvents((cur) =>
        cur.map((item) =>
          item.id === ev.id
            ? { ...item, status: nextStatus, completed: nextStatus === "completed" }
            : item
        )
      );
      setDetailEvent((cur) =>
        cur && cur.id === ev.id
          ? { ...cur, status: nextStatus, completed: nextStatus === "completed" }
          : cur
      );

      try {
        const res = await fetch(`/api/calendar/events/${ev.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (
            nextStatus === "cancelled" &&
            Array.isArray(data?.waitlistSuggestions) &&
            data.waitlistSuggestions.length > 0
          ) {
            setWaitlistMatchAlert({
              freedStart: getEventLocalRange(ev).start,
              suggestions: data.waitlistSuggestions,
            });
          }
          await fetchWindowedEvents();
          return;
        }
        if (res.status === 409) {
          const err = await res.json().catch(() => null);
          setEvents(prevEvents);
          setDetailEvent(ev);
          setConflictAlert(err?.error || "Conflito ao reativar evento.");
          return;
        }
      } catch {}

      try {
        const raw = localStorage.getItem("@sumios:calendar-events-v2");
        if (raw) {
          const list: CalendarEvent[] = JSON.parse(raw);
          const updated = list.map((x) =>
            x.id === ev.id
              ? { ...x, status: nextStatus, completed: nextStatus === "completed" }
              : x
          );
          localStorage.setItem("@sumios:calendar-events-v2", JSON.stringify(updated));
        }
      } catch {}
    },
    [events, fetchWindowedEvents]
  );

  const handleStartResize = useCallback(
    (e: React.MouseEvent, ev: CalendarEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const startY = e.clientY;
      const range = getEventLocalRange(ev);
      const origDurationMs = Math.max(
        15 * 60 * 1000,
        range.end.getTime() - range.start.getTime()
      );
      let latestEnd = new Date(range.end);

      const onMove = (moveEvt: MouseEvent) => {
        const deltaY = moveEvt.clientY - startY;
        const deltaMins = Math.round((deltaY / HOUR_HEIGHT_PX) * 60 / 15) * 15;
        const nextDurMs = Math.max(15 * 60 * 1000, origDurationMs + deltaMins * 60 * 1000);
        latestEnd = new Date(range.start.getTime() + nextDurMs);
        setEvents((cur) =>
          cur.map((item) =>
            item.id === ev.id ? { ...item, end_at: latestEnd.toISOString() } : item
          )
        );
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        if (latestEnd.getTime() !== range.end.getTime()) {
          void handleMoveOrResizeEvent(ev, range.start, latestEnd);
        }
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [handleMoveOrResizeEvent]
  );

  const handleAddWaitlist = async (payload: {
    lead_id?: string | null;
    client_name: string;
    contact_phone?: string;
    preferred_owner_name?: string;
    category: string;
    desired_window: string;
    notes?: string;
  }) => {
    const res = await fetch("/api/calendar/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      fetchWaitlist();
    }
  };

  const handleDismissWaitlist = async (id: string) => {
    await fetch("/api/calendar/waitlist", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "dismissed" }),
    }).catch(() => {});
    fetchWaitlist();
  };

  const handleScheduleFromWaitlist = (item: WaitlistItem, targetStart?: Date) => {
    const d = targetStart || anchorDate;
    setShowWaitlistDrawer(false);
    setWaitlistMatchAlert(null);
    setSchedulingWaitlistId(item.id);
    setEditingEvent({
      id: "",
      title: `${item.category}: ${item.client_name}`,
      clientName: item.client_name,
      type: "meeting",
      date: toLocalDateKey(d),
      time: targetStart
        ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
        : "10:00",
      category: item.category,
      owner_name: item.preferred_owner_name,
      lead_id: item.lead_id,
      notes: item.notes,
    });
    setIsEventModalOpen(true);
  };

  const handleSaveLeadFromCalendar = (
    leadData: Omit<Lead, "id" | "updatedAt"> & { id?: string }
  ) => {
    try {
      const raw = localStorage.getItem("@sumios:leads-data-v2");
      const list: Lead[] = raw ? JSON.parse(raw) : [];
      const updated = leadData.id
        ? list.map((l) =>
            l.id === leadData.id ? { ...l, ...leadData, updatedAt: "Atualizado agora" } : l
          )
        : [{ ...leadData, id: `lead-${Date.now()}`, updatedAt: "Agora" }, ...list];
      localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(updated));
      setCrmLeads(updated);
      window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "leads" } }));
    } catch {}
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await fetch(`/api/calendar/events/${id}`, { method: "DELETE" });
    } catch {}
    try {
      const raw = localStorage.getItem("@sumios:calendar-events-v2");
      if (raw) {
        const list: CalendarEvent[] = JSON.parse(raw);
        localStorage.setItem(
          "@sumios:calendar-events-v2",
          JSON.stringify(list.filter((e) => e.id !== id))
        );
      }
    } catch {}
    await fetchWindowedEvents();
  };

  // Mini Calendário Mensal
  const miniCalendarDays = useMemo(() => {
    const y = miniMonthDate.getFullYear();
    const m = miniMonthDate.getMonth();
    const firstDay = new Date(y, m, 1).getDay();
    const totalDays = new Date(y, m + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(new Date(y, m, d));
    return cells;
  }, [miniMonthDate]);

  const hoursList = useMemo(() => {
    const arr: number[] = [];
    for (let h = CALENDAR_START_HOUR; h < CALENDAR_END_HOUR; h++) arr.push(h);
    return arr;
  }, []);

  const ownerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) if (ev.owner_name) set.add(ev.owner_name);
    for (const l of crmLeads) if (l.ownerName) set.add(l.ownerName);
    return [
      { label: "Responsável: Todos", value: "all" },
      ...Array.from(set).map((o) => ({ label: o, value: o })),
    ];
  }, [events, crmLeads]);

  const todayKey = toLocalDateKey(new Date());
  const anchorKey = toLocalDateKey(anchorDate);

  const visibleGridDays = useMemo(() => {
    if (viewMode !== "week" || availabilityRules.length === 0) {
      return windowBounds.days;
    }
    const activeSet = new Set(
      availabilityRules.filter((r) => r.active).map((r) => r.day_of_week)
    );
    const filtered = windowBounds.days.filter((d) => activeSet.has(d.getDay()));
    return filtered.length > 0 ? filtered : windowBounds.days;
  }, [viewMode, windowBounds.days, availabilityRules]);

  return (
    <div className="space-y-5 pb-12 select-none">
      {/* ── BARRA SUPERIOR ── */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            AGENDA COMERCIAL & OPERACIONAL
          </span>
          <h1 className="text-[32px] font-extrabold tracking-[-0.035em] text-[#18181b] leading-tight font-display mt-0.5 capitalize">
            {windowBounds.titleLabel}
          </h1>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center justify-end gap-2">
          <div className="inline-flex items-center bg-white border border-[#eef0f6] rounded-full p-1 shadow-2xs">
            <button
              type="button"
              onClick={handlePrevPeriod}
              title="Período anterior"
              className="w-8 h-8 rounded-full hover:bg-[#f4f5f9] text-[#475569] flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNextPeriod}
              title="Próximo período"
              className="w-8 h-8 rounded-full hover:bg-[#f4f5f9] text-[#475569] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Seletor Dia / Semana / Mês */}
          <div className="inline-flex items-center bg-[#f4f5f9] border border-[#eef0f6] rounded-full p-1">
            {(
              [
                ["day", "Dia"],
                ["week", "Semana"],
                ["month", "Mês"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  viewMode === mode
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "text-[#64748b] hover:text-[#18181b]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowFiltersDrawer(true)}
            className="xl:hidden px-3.5 py-2 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[#475569] hover:text-[#18181b] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-[#6c63ff]" />
            <span>Filtros / Data</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAvailabilityModal(true)}
            className="px-3.5 py-2 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[#475569] hover:text-[#18181b] text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5 text-[#6c63ff]" />
            <span>Expediente</span>
          </button>

          <button
            type="button"
            onClick={() => setShowWaitlistDrawer((v) => !v)}
            className="px-3.5 py-2 rounded-full bg-[#f1effe] hover:bg-[#e5e0fd] text-[#6c63ff] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Lista de Espera ({waitlistItems.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setSelectedDateForNewEvent(anchorKey);
              setDefaultModalTime("12:00");
              setDefaultModalKind("block");
              setIsEventModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Ban className="w-3.5 h-3.5" />
            <span>Bloquear</span>
          </button>

          <button
            type="button"
            title="Expandir calendário em tela cheia"
            aria-label="Expandir calendário"
            onClick={() => setIsExpanded(true)}
            className="w-10 h-10 rounded-full bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[#475569] hover:text-[#6c63ff] shadow-2xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" strokeWidth={2.2} />
          </button>

          <button
            type="button"
            title="Novo compromisso"
            aria-label="Novo compromisso"
            onClick={() => {
              setEditingEvent(null);
              setSelectedDateForNewEvent(anchorKey);
              setDefaultModalTime("10:00");
              setDefaultModalKind("appointment");
              setIsEventModalOpen(true);
            }}
            className="w-10 h-10 rounded-full bg-[#6c63ff] hover:bg-[#5b52e5] text-white shadow-md shadow-[#6c63ff]/25 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5 text-white" strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {conflictAlert && (
        <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{conflictAlert}</span>
          </div>
          <button
            type="button"
            onClick={() => setConflictAlert(null)}
            className="p-1 rounded hover:bg-red-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {waitlistMatchAlert && (
        <div className="px-4 py-3 rounded-2xl bg-[#f1effe] border border-[#6c63ff]/30 text-[#1e1b4b] text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#6c63ff] shrink-0" />
            <span>
              <strong>Horário liberado!</strong>{" "}
              {waitlistMatchAlert.suggestions.length} contato(s) compatível(is) na Lista de Espera:
              {" "}
              <strong>{waitlistMatchAlert.suggestions[0].client_name}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleScheduleFromWaitlist(
                  waitlistMatchAlert.suggestions[0],
                  waitlistMatchAlert.freedStart
                )
              }
              className="px-3 py-1.5 rounded-full bg-[#6c63ff] text-white font-bold cursor-pointer"
            >
              Encaixar agora
            </button>
            <button
              type="button"
              onClick={() => setWaitlistMatchAlert(null)}
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── LAYOUT PRINCIPAL: COLUNA LATERAL ESQUERDA + GRADE HORÁRIA ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {showFiltersDrawer && (
          <div
            className="fixed inset-0 bg-black/40 z-40 xl:hidden"
            onClick={() => setShowFiltersDrawer(false)}
          />
        )}
        {/* COLUNA LATERAL ESQUERDA: MINI CALENDÁRIO + FILTROS COMBINÁVEIS (fixa em >=1280px, drawer em <1280px) */}
        <aside
          className={
            showFiltersDrawer
              ? "fixed inset-y-0 left-0 z-50 w-[min(320px,90vw)] bg-[#f8f9fc] p-4 overflow-y-auto space-y-4 shadow-2xl xl:static xl:z-auto xl:w-auto xl:p-0 xl:bg-transparent xl:shadow-none xl:col-span-3"
              : "hidden xl:block xl:col-span-3 space-y-4"
          }
        >
          {/* Mini Calendário Mensal */}
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold capitalize text-[#18181b]">
                {MONTHS[miniMonthDate.getMonth()]} {miniMonthDate.getFullYear()}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setMiniMonthDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                    )
                  }
                  className="w-6 h-6 rounded-full hover:bg-[#f4f5f9] flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMiniMonthDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                    )
                  }
                  className="w-6 h-6 rounded-full hover:bg-[#f4f5f9] flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#94a3b8]">
              {WEEKDAYS_SHORT.map((w) => (
                <span key={w}>{w[0]}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {miniCalendarDays.map((d, idx) => {
                if (!d) return <div key={`empty-${idx}`} />;
                const key = toLocalDateKey(d);
                const isToday = key === todayKey;
                const isSelected = key === anchorKey;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAnchorDate(d)}
                    className={`w-7 h-7 mx-auto rounded-full text-[11px] font-bold flex items-center justify-center transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#6c63ff] text-white shadow-sm"
                        : isToday
                        ? "bg-[#f1effe] text-[#6c63ff]"
                        : "text-[#475569] hover:bg-[#f4f5f9]"
                    }`}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filtros Combináveis */}
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748b]">
                Filtros da Agenda
              </span>
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-[11px] font-bold text-[#6c63ff] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <FilterX className="w-3 h-3" />
                <span>Limpar filtros</span>
              </button>
            </div>

            <div className="space-y-2">
              <PillDropdown
                label="Status: Todos"
                value={statusFilter}
                onChange={setStatusFilter}
                className="w-full justify-between"
                options={[
                  { label: "Status: Todos", value: "all" },
                  { label: "Agendado", value: "scheduled" },
                  { label: "Confirmado", value: "confirmed" },
                  { label: "Em andamento", value: "in_progress" },
                  { label: "Concluído", value: "completed" },
                  { label: "Cancelado", value: "cancelled" },
                  { label: "No-show", value: "no_show" },
                ]}
              />

              <PillDropdown
                label="Responsável: Todos"
                value={ownerFilter}
                onChange={setOwnerFilter}
                className="w-full justify-between"
                options={ownerOptions}
              />

              <PillDropdown
                label="Contato / Lead: Todos"
                value={leadFilter}
                onChange={setLeadFilter}
                className="w-full justify-between"
                options={[
                  { label: "Contato / Lead: Todos", value: "all" },
                  ...crmLeads.slice(0, 40).map((l) => ({
                    label: l.clientName || l.title,
                    value: l.id,
                  })),
                ]}
              />

              <PillDropdown
                label="Tipo: Todos"
                value={categoryFilter}
                onChange={setCategoryFilter}
                className="w-full justify-between"
                options={[
                  { label: "Tipo: Todos", value: "all" },
                  { label: "Reunião", value: "Reunião" },
                  { label: "Follow-up", value: "Follow-up" },
                  { label: "Demonstração", value: "Demonstração" },
                  { label: "Retorno", value: "Retorno" },
                  { label: "Sessão", value: "Sessão" },
                  { label: "Call", value: "call" },
                  { label: "Entrega", value: "delivery" },
                ]}
              />
            </div>

            {loadingEvents && (
              <div className="flex items-center gap-1.5 text-[11px] text-[#6c63ff] font-semibold pt-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Atualizando janela visível...</span>
              </div>
            )}
          </div>
        </aside>

        {/* ÁREA PRINCIPAL: GRADE HORÁRIA PROPORCIONAL (DIA / SEMANA) OU MÊS */}
        <section
          className={
            isExpanded
              ? "fixed inset-0 z-[80] bg-white flex flex-col overflow-hidden"
              : "xl:col-span-9 bg-white border border-[#eef0f6] rounded-[28px] shadow-[0_20px_50px_-15px_rgba(30,27,75,0.08)] overflow-hidden min-w-0"
          }
        >
          {isExpanded && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-b border-[#eef0f6] bg-white shrink-0">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-extrabold text-[#18181b] capitalize">
                  {windowBounds.titleLabel}
                </h2>
                <div className="inline-flex items-center bg-[#f8f9fc] border border-[#eef0f6] rounded-full p-0.5">
                  <button
                    type="button"
                    onClick={handlePrevPeriod}
                    title="Período anterior"
                    className="w-7 h-7 rounded-full hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextPeriod}
                    title="Próximo período"
                    className="w-7 h-7 rounded-full hover:bg-white text-[#475569] flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center bg-[#f4f5f9] border border-[#eef0f6] rounded-full p-1">
                  {(
                    [
                      ["day", "Dia"],
                      ["week", "Semana"],
                      ["month", "Mês"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewMode(mode)}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                        viewMode === mode
                          ? "bg-[#6c63ff] text-white shadow-xs"
                          : "text-[#64748b] hover:text-[#18181b]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  title="Novo compromisso"
                  onClick={() => {
                    setEditingEvent(null);
                    setSelectedDateForNewEvent(anchorKey);
                    setDefaultModalTime("10:00");
                    setDefaultModalKind("appointment");
                    setIsEventModalOpen(true);
                  }}
                  className="w-9 h-9 rounded-full bg-[#6c63ff] hover:bg-[#5b52e5] text-white shadow-sm flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-white" strokeWidth={2.5} />
                </button>

                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  title="Sair da tela cheia (Esc)"
                  className="px-3.5 py-2 rounded-full bg-[#18181b] hover:bg-[#27272a] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Minimizar</span>
                </button>
              </div>
            </div>
          )}
          {viewMode === "month" ? (
            <div className="p-4">
              <div className="grid grid-cols-7 gap-2 pb-2 border-b border-[#eef0f6] text-center text-[11px] font-extrabold uppercase text-[#94a3b8]">
                {WEEKDAYS_SHORT.map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2 pt-2">
                {windowBounds.days.map((d) => {
                  const key = toLocalDateKey(d);
                  const isCurrentMonth = d.getMonth() === anchorDate.getMonth();
                  const isToday = key === todayKey;
                  const dayEvents = events.filter(
                    (ev) => toLocalDateKey(getEventLocalRange(ev).start) === key
                  );
                  return (
                    <div
                      key={key}
                      onClick={() => {
                        setAnchorDate(d);
                        setViewMode("day");
                      }}
                      className={`min-h-[104px] rounded-2xl border p-2 cursor-pointer transition-colors ${
                        isToday
                          ? "border-[#6c63ff] bg-[#f1effe]/35"
                          : isCurrentMonth
                          ? "border-[#eef0f6] bg-white hover:bg-[#f8f9fc]"
                          : "border-[#eef0f6]/60 bg-slate-50/50 opacity-60"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`text-xs font-extrabold ${
                            isToday ? "text-[#6c63ff]" : "text-[#18181b]"
                          }`}
                        >
                          {d.getDate()}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="text-[10px] font-bold text-[#6c63ff]">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {dayEvents.slice(0, 3).map((ev) => {
                          if (ev.kind === "task") {
                            const phase = getCalendarTaskPhase(ev);
                            const meta = CALENDAR_TASK_PHASE_META[phase];
                            return (
                              <div
                                key={ev.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailEvent(ev);
                                }}
                                title={`${ev.title} · ${meta.label}${ev.time ? ` (${ev.time})` : ""}`}
                                style={{
                                  backgroundColor: meta.bg,
                                  color: meta.text,
                                }}
                                className="px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center justify-between gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
                              >
                                <span className="truncate">
                                  {ev.title}
                                  {ev.time ? ` · ${ev.time}` : ""}
                                </span>
                                <button
                                  type="button"
                                  title={phase === "completed" ? "Reabrir tarefa" : "Marcar como concluída"}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStatusChange(
                                      ev,
                                      phase === "completed" ? "scheduled" : "completed"
                                    );
                                  }}
                                  className="shrink-0 cursor-pointer hover:scale-110 transition-transform"
                                >
                                  {phase === "overdue" ? (
                                    <X className="w-3.5 h-3.5" strokeWidth={3} />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2.5} />
                                  )}
                                </button>
                              </div>
                            );
                          }

                          const st = getCalendarStatusMeta(ev.status, ev.completed);
                          const isBlock = ev.kind === "block";
                          const isCompleted = Boolean(ev.completed || ev.status === "completed");
                          const CategoryIcon = getCategoryIcon(ev.category, isBlock);
                          const cardTheme = !isBlock
                            ? getFlatCardTheme(ev.color, ev.category)
                            : undefined;
                          return (
                            <div
                              key={ev.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailEvent(ev);
                              }}
                              style={{
                                ...( !isBlock && cardTheme
                                  ? {
                                      backgroundColor: cardTheme.bg,
                                      borderColor: cardTheme.border,
                                    }
                                  : {}),
                                opacity: isCompleted ? 0.48 : ev.status === "cancelled" ? 0.6 : 1,
                              }}
                              className={`relative overflow-hidden px-1.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 shadow-xs transition-opacity ${
                                isBlock
                                  ? "bg-slate-200/80 border-slate-300 text-slate-600"
                                  : "text-white"
                              } ${isCompleted ? "saturate-[0.7]" : ""} ${
                                ev.status === "cancelled" ? "line-through" : ""
                              }`}
                            >
                              <CategoryIcon className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">
                                {ev.time} {ev.title}
                              </span>
                              {!isBlock && cardTheme && (
                                <span
                                  className="absolute inset-x-0 bottom-0 h-[3px] bg-black/15"
                                  title={`Status: ${st.label}`}
                                >
                                  <span
                                    className="block h-full"
                                    style={{
                                      width: st.barWidth,
                                      backgroundColor: cardTheme.bar,
                                    }}
                                  />
                                </span>
                              )}
                            </div>
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <p className="text-[10px] text-[#64748b] font-semibold">
                            +{dayEvents.length - 3} mais
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className={isExpanded ? "flex-1 overflow-auto flex flex-col" : "overflow-x-auto"}>
              <div
                className={
                  isExpanded
                    ? `${visibleGridDays.length > 1 ? "min-w-[680px]" : "w-full"} flex-1 flex flex-col`
                    : visibleGridDays.length > 1
                    ? "min-w-[680px]"
                    : "w-full"
                }
              >
                {/* Cabeçalho dos dias — estilo limpo com dia da semana + DD.MM.YYYY */}
                <div
                  className="grid bg-white pt-3"
                  style={{
                    gridTemplateColumns: `72px repeat(${visibleGridDays.length}, minmax(0, 1fr))`,
                  }}
                >
                  <div />
                  {visibleGridDays.map((d) => {
                    const key = toLocalDateKey(d);
                    const isToday = key === todayKey;
                    const formattedDate = `${String(d.getDate()).padStart(2, "0")}.${String(
                      d.getMonth() + 1
                    ).padStart(2, "0")}.${d.getFullYear()}`;
                    return (
                      <div
                        key={key}
                        style={
                          isToday
                            ? {
                                backgroundColor: "#f2f4fa",
                                backgroundImage:
                                  "linear-gradient(125deg, rgba(255,255,255,0.85) 0%, rgba(235,239,249,0.5) 45%, rgba(255,255,255,0.75) 100%)",
                              }
                            : undefined
                        }
                        className={`py-3 px-2 text-center border-l border-[#f1f5f9] rounded-t-[20px] ${
                          isToday ? "shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]" : "bg-white"
                        }`}
                      >
                        <p className="text-[13px] font-bold text-[#18181b] leading-tight">
                          {WEEKDAYS_FULL[d.getDay()]}
                        </p>
                        <p
                          className={`text-[11.5px] font-medium mt-0.5 tabular-nums ${
                            isToday ? "text-[#3b82f6] font-semibold" : "text-[#64748b]"
                          }`}
                        >
                          {formattedDate}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Grade Horária Proporcional + Algoritmo de Colisão Visual */}
                <div
                  className={`grid relative overflow-y-auto bg-white ${
                    isExpanded ? "flex-1" : "max-h-[680px]"
                  }`}
                  style={{
                    gridTemplateColumns: `72px repeat(${visibleGridDays.length}, minmax(0, 1fr))`,
                  }}
                >
                  {/* Linha indicadora do horário atual */}
                  {(() => {
                    const now = new Date();
                    const nowHour = now.getHours() + now.getMinutes() / 60;
                    if (nowHour < CALENDAR_START_HOUR || nowHour > CALENDAR_END_HOUR) return null;
                    const topPx = (nowHour - CALENDAR_START_HOUR) * HOUR_HEIGHT_PX;
                    return (
                      <div
                        className="pointer-events-none absolute left-[66px] right-0 z-20 flex items-center"
                        style={{ top: `${topPx}px` }}
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-[#3b82f6] ring-2 ring-white shadow-sm -ml-1 shrink-0" />
                        <div className="h-[2px] flex-1 bg-[#3b82f6]" />
                      </div>
                    );
                  })()}

                  {/* Eixo de horas à esquerda */}
                  <div className="bg-white">
                    {hoursList.map((h) => (
                      <div
                        key={h}
                        style={{ height: `${HOUR_HEIGHT_PX}px` }}
                        className="pr-3 pt-1 text-right text-[12.5px] font-bold text-[#18181b] tabular-nums"
                      >
                        {String(h).padStart(2, "0")}:00
                      </div>
                    ))}
                  </div>

                  {/* Colunas dos dias */}
                  {visibleGridDays.map((d) => {
                    const dayKey = toLocalDateKey(d);
                    const isToday = dayKey === todayKey;
                    const positioned = computeCollisionLayout(
                      events,
                      d,
                      HOUR_HEIGHT_PX,
                      CALENDAR_START_HOUR,
                      CALENDAR_END_HOUR
                    );

                    return (
                      <div
                        key={dayKey}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const evId = draggedEventIdRef.current;
                          draggedEventIdRef.current = null;
                          if (!evId) return;
                          const ev = events.find((x) => x.id === evId);
                          if (!ev) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const offsetY = Math.max(0, e.clientY - rect.top);
                          const totalMinutes =
                            CALENDAR_START_HOUR * 60 +
                            Math.round(((offsetY / HOUR_HEIGHT_PX) * 60) / 15) * 15;
                          const h = Math.min(22, Math.floor(totalMinutes / 60));
                          const m = totalMinutes % 60;
                          const oldRange = getEventLocalRange(ev);
                          const durMs = Math.max(
                            15 * 60 * 1000,
                            oldRange.end.getTime() - oldRange.start.getTime()
                          );
                          const nextStart = new Date(
                            d.getFullYear(),
                            d.getMonth(),
                            d.getDate(),
                            h,
                            m,
                            0,
                            0
                          );
                          const nextEnd = new Date(nextStart.getTime() + durMs);
                          void handleMoveOrResizeEvent(ev, nextStart, nextEnd);
                        }}
                        className={`relative border-l border-[#f1f5f9] ${
                          isToday ? "" : "bg-white"
                        }`}
                        style={{
                          height: `${hoursList.length * HOUR_HEIGHT_PX}px`,
                          ...(isToday
                            ? {
                                backgroundColor: "#f2f4fa",
                                backgroundImage:
                                  "linear-gradient(125deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.85) 16%, rgba(232,237,248,0.45) 34%, rgba(255,255,255,0.72) 52%, rgba(232,237,248,0.4) 72%, rgba(255,255,255,0.65) 100%)",
                              }
                            : {}),
                        }}
                      >
                        {/* Células de hora (destaque de expediente + clique no slot vazio) */}
                        {hoursList.map((h) => {
                          const outside = isHourOutsideAvailability(
                            d.getDay(),
                            h,
                            availabilityRules
                          );
                          return (
                            <div
                              key={h}
                              style={{ height: `${HOUR_HEIGHT_PX}px` }}
                              onClick={() => {
                                setEditingEvent(null);
                                setSelectedDateForNewEvent(dayKey);
                                setDefaultModalTime(`${String(h).padStart(2, "0")}:00`);
                                setDefaultModalKind("appointment");
                                setIsEventModalOpen(true);
                              }}
                              className={`transition-colors cursor-pointer ${
                                outside
                                  ? "bg-slate-100/55 hover:bg-slate-100/80"
                                  : isToday
                                  ? "hover:bg-white/45"
                                  : "hover:bg-[#f1effe]/25"
                              }`}
                            />
                          );
                        })}

                        {/* Cards posicionados matematicamente com Colisão Visual + Drag & Drop + Resize */}
                        {positioned.map((pos) => {
                          const ev = pos.event;
                          const widthPct = 100 / pos.totalColumns;
                          const leftPct = pos.columnIndex * widthPct;
                          const localRange = getEventLocalRange(ev);
                          const timeLabel = `${String(localRange.start.getHours()).padStart(
                            2,
                            "0"
                          )}:${String(localRange.start.getMinutes()).padStart(2, "0")}`;

                          if (ev.kind === "task") {
                            const phase = getCalendarTaskPhase(ev);
                            const meta = CALENDAR_TASK_PHASE_META[phase];
                            return (
                              <div
                                key={ev.id}
                                draggable
                                onDragStart={() => {
                                  draggedEventIdRef.current = ev.id;
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailEvent(ev);
                                }}
                                title={`${ev.title} · ${meta.label} (${timeLabel})`}
                                style={{
                                  top: `${pos.topPx + 3}px`,
                                  height: `${Math.max(32, Math.min(44, pos.heightPx - 6))}px`,
                                  left: `calc(${leftPct}% + 5px)`,
                                  width: `calc(${widthPct}% - 10px)`,
                                  backgroundColor: meta.bg,
                                  color: meta.text,
                                }}
                                className="group absolute rounded-full px-3.5 py-1.5 flex items-center justify-between gap-2 overflow-hidden cursor-grab active:cursor-grabbing z-10 font-bold text-xs transition-opacity hover:opacity-95"
                              >
                                <span className="truncate">
                                  {ev.title}
                                  <span className="ml-1.5 opacity-75 font-semibold text-[11px]">
                                    {timeLabel}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  title={phase === "completed" ? "Reabrir tarefa" : "Marcar como concluída"}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStatusChange(
                                      ev,
                                      phase === "completed" ? "scheduled" : "completed"
                                    );
                                  }}
                                  className="shrink-0 cursor-pointer hover:scale-110 transition-transform"
                                >
                                  {phase === "overdue" ? (
                                    <X className="w-4 h-4" strokeWidth={3} />
                                  ) : (
                                    <CheckCircle2 className="w-4 h-4" strokeWidth={2.5} />
                                  )}
                                </button>
                              </div>
                            );
                          }

                          const isBlock = ev.kind === "block";
                          const isCompleted = Boolean(ev.completed || ev.status === "completed");
                          const st = getCalendarStatusMeta(ev.status, ev.completed);
                          const CategoryIcon = getCategoryIcon(ev.category, isBlock);

                          const cardTheme = !isBlock
                            ? getFlatCardTheme(ev.color, ev.category)
                            : undefined;

                          const resolvedOwners =
                            ev.owners && ev.owners.length > 0
                              ? ev.owners
                              : ev.owner_name || ev.owner_avatar || (profile && ev.owner_id === profile.id)
                              ? [
                                  {
                                    id: ev.owner_id || profile?.id,
                                    name: ev.owner_name || profile?.full_name || "Responsável",
                                    avatar_url:
                                      ev.owner_avatar ||
                                      (ev.owner_id && profile?.id === ev.owner_id
                                        ? profile.avatar_url
                                        : null),
                                  },
                                ]
                              : profile
                              ? [
                                  {
                                    id: profile.id,
                                    name: profile.full_name || "Você",
                                    avatar_url: profile.avatar_url || null,
                                  },
                                ]
                              : [];

                          const isCompact = pos.heightPx < 54;

                          return (
                            <div
                              key={ev.id}
                              draggable
                              onDragStart={() => {
                                draggedEventIdRef.current = ev.id;
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailEvent(ev);
                              }}
                              style={{
                                top: `${pos.topPx + 3}px`,
                                height: `${Math.max(30, pos.heightPx - 6)}px`,
                                left: `calc(${leftPct}% + 5px)`,
                                width: `calc(${widthPct}% - 10px)`,
                                backgroundImage: isBlock
                                  ? "repeating-linear-gradient(135deg, rgba(148,163,184,0.16), rgba(148,163,184,0.16) 6px, rgba(241,245,249,0.9) 6px, rgba(241,245,249,0.9) 12px)"
                                  : undefined,
                                backgroundColor: !isBlock && cardTheme ? cardTheme.bg : undefined,
                                borderColor: !isBlock && cardTheme ? cardTheme.border : undefined,
                                opacity: isCompleted ? 0.48 : ev.status === "cancelled" ? 0.62 : 1,
                              }}
                              className={`group absolute rounded-[20px] border px-3 pt-2.5 pb-3 overflow-hidden cursor-grab active:cursor-grabbing transition-all hover:shadow-xl z-10 ${
                                isBlock
                                  ? "border-slate-300 text-slate-600 shadow-xs"
                                  : "text-white shadow-[0_10px_24px_-6px_rgba(0,0,0,0.16)]"
                              } ${isCompleted ? "saturate-[0.7]" : ""} ${
                                ev.status === "cancelled" ? "line-through" : ""
                              }`}
                            >
                              {isCompact ? (
                                <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold leading-tight">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <CategoryIcon className="w-3.5 h-3.5 shrink-0 text-white/95" />
                                    {!isBlock && resolvedOwners.length > 0 && (
                                      <div className="flex items-center -space-x-1 shrink-0">
                                        {resolvedOwners.slice(0, 3).map((owner, idx) => (
                                          <span
                                            key={`${owner.id || owner.name}-${idx}`}
                                            title={owner.name}
                                            className="w-4.5 h-4.5 rounded-full ring-1.5 ring-white bg-white/25 overflow-hidden flex items-center justify-center text-[8px] font-extrabold text-white"
                                          >
                                            {owner.avatar_url ? (
                                              <img
                                                src={owner.avatar_url}
                                                alt={owner.name}
                                                className="w-full h-full object-cover"
                                              />
                                            ) : (
                                              (owner.name || "R").charAt(0).toUpperCase()
                                            )}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    <span className="truncate">{ev.title}</span>
                                  </div>
                                  <span className="shrink-0 text-[10px] opacity-85">
                                    {timeLabel}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-col h-full justify-start pb-1">
                                  {/* Linha superior: Ícone da categoria + Avatares dos responsáveis + Botão (+) */}
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <CategoryIcon
                                        className={`w-4 h-4 shrink-0 ${
                                          isBlock ? "text-slate-600" : "text-white"
                                        }`}
                                      />
                                      {!isBlock && (
                                        <div className="flex items-center -space-x-1.5 shrink-0">
                                          {resolvedOwners.slice(0, 3).map((owner, idx) => (
                                            <span
                                              key={`${owner.id || owner.name}-${idx}`}
                                              title={owner.name}
                                              className="w-6 h-6 rounded-full ring-2 ring-white bg-white/25 overflow-hidden flex items-center justify-center text-[9.5px] font-extrabold text-white shadow-xs"
                                            >
                                              {owner.avatar_url ? (
                                                <img
                                                  src={owner.avatar_url}
                                                  alt={owner.name}
                                                  className="w-full h-full object-cover"
                                                />
                                              ) : (
                                                (owner.name || "R").charAt(0).toUpperCase()
                                              )}
                                            </span>
                                          ))}
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setEditingEvent(ev);
                                              setIsEventModalOpen(true);
                                            }}
                                            title="Editar compromisso / responsáveis"
                                            className="w-6 h-6 rounded-full bg-white text-[#475569] hover:text-[#18181b] flex items-center justify-center shadow-xs ring-2 ring-white cursor-pointer"
                                          >
                                            <Plus className="w-3 h-3" strokeWidth={2.5} />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Título do compromisso */}
                                  <div className="mt-2 min-w-0">
                                    <p className="text-[12.5px] font-semibold leading-[1.35] line-clamp-3">
                                      {ev.title}
                                    </p>
                                    {pos.heightPx >= 100 && (ev.clientName || isBlock) && (
                                      <p className="text-[10.5px] truncate opacity-85 mt-1">
                                        {ev.clientName || (isBlock ? "Bloqueio de agenda" : "")}
                                        {ev.session_number && ev.total_sessions
                                          ? ` · Sessão ${ev.session_number}/${ev.total_sessions}`
                                          : ""}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Barra de Status no fundo do card (tom mais forte e escuro da cor do card) */}
                              {!isBlock && cardTheme && (
                                <div
                                  className="absolute inset-x-0 bottom-0 h-1.5 bg-black/15"
                                  title={`Status: ${st.label}`}
                                >
                                  <div
                                    className="h-full transition-all duration-300"
                                    style={{
                                      width: st.barWidth,
                                      backgroundColor: cardTheme.bar,
                                    }}
                                  />
                                </div>
                              )}

                              {/* Alça de Resize pela borda inferior */}
                              <div
                                onMouseDown={(e) => handleStartResize(e, ev)}
                                onClick={(e) => e.stopPropagation()}
                                title="Arraste para ajustar duração"
                                className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100 bg-white/20 transition-opacity"
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <WaitlistDrawer
        isOpen={showWaitlistDrawer}
        items={waitlistItems}
        crmLeads={crmLeads}
        onClose={() => setShowWaitlistDrawer(false)}
        onAdd={handleAddWaitlist}
        onSchedule={(item) => handleScheduleFromWaitlist(item)}
        onDismiss={(id) => void handleDismissWaitlist(id)}
      />

      <EventDetailDrawer
        event={detailEvent}
        linkedLead={
          detailEvent
            ? crmLeads.find(
                (l) =>
                  (detailEvent.lead_id && l.id === detailEvent.lead_id) ||
                  (detailEvent.clientName &&
                    l.clientName.toLowerCase() === detailEvent.clientName.toLowerCase())
              ) || null
            : null
        }
        onClose={() => setDetailEvent(null)}
        onStatusChange={handleStatusChange}
        onEdit={(ev) => {
          setDetailEvent(null);
          setEditingEvent(ev);
          setIsEventModalOpen(true);
        }}
        onDelete={(id) => {
          setDetailEvent(null);
          void handleDeleteEvent(id);
        }}
        onOpenLeadProfile={(lead) => {
          setDetailEvent(null);
          setLeadToOpen(lead);
          setLeadModalOpen(true);
        }}
      />

      <EventModal
        isOpen={isEventModalOpen}
        onClose={() => setIsEventModalOpen(false)}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
        eventToEdit={editingEvent}
        defaultDate={selectedDateForNewEvent}
        defaultTime={defaultModalTime}
        defaultKind={defaultModalKind}
        crmLeads={crmLeads}
      />

      <LeadModal
        isOpen={leadModalOpen}
        onClose={() => setLeadModalOpen(false)}
        onSave={handleSaveLeadFromCalendar}
        leadToEdit={leadToOpen}
        columns={crmColumns}
      />

      {showAvailabilityModal && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-sm"
            onClick={() => setShowAvailabilityModal(false)}
          />
          <div className="relative w-full max-w-md bg-white border border-[#eef0f6] rounded-[28px] p-6 shadow-2xl z-10 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
              <div>
                <h3 className="text-lg font-extrabold text-[#18181b]">
                  Horário de Expediente
                </h3>
                <p className="text-xs text-[#64748b]">
                  Horários fechados ficam destacados na grade, mas você ainda pode agendar neles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAvailabilityModal(false)}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-[55dvh] overflow-y-auto">
              {availabilityRules.map((rule) => (
                <div
                  key={rule.day_of_week}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setAvailabilityRules((prev) =>
                        prev.map((r) =>
                          r.day_of_week === rule.day_of_week
                            ? { ...r, active: !r.active }
                            : r
                        )
                      )
                    }
                    className={`w-20 py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                      rule.active
                        ? "bg-[#6c63ff] text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {WEEKDAYS_SHORT[rule.day_of_week]}
                  </button>

                  {rule.active ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={rule.start_time}
                        onChange={(e) =>
                          setAvailabilityRules((prev) =>
                            prev.map((r) =>
                              r.day_of_week === rule.day_of_week
                                ? { ...r, start_time: e.target.value }
                                : r
                            )
                          )
                        }
                        className="bg-white border border-[#eef0f6] rounded-xl px-2 py-1 text-xs font-bold outline-none"
                      />
                      <span className="text-[#94a3b8]">às</span>
                      <input
                        type="time"
                        value={rule.end_time}
                        onChange={(e) =>
                          setAvailabilityRules((prev) =>
                            prev.map((r) =>
                              r.day_of_week === rule.day_of_week
                                ? { ...r, end_time: e.target.value }
                                : r
                            )
                          )
                        }
                        className="bg-white border border-[#eef0f6] rounded-xl px-2 py-1 text-xs font-bold outline-none"
                      />
                    </div>
                  ) : (
                    <span className="text-[#94a3b8] font-semibold pr-2">Fechado</span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#eef0f6]">
              <button
                type="button"
                onClick={() => setShowAvailabilityModal(false)}
                className="px-4 py-2 rounded-full bg-[#f4f5f9] text-xs font-bold text-[#64748b] cursor-pointer"
              >
                Cancelar
              </button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSaveAvailability(availabilityRules)}
                className="rounded-full px-5 py-2 text-xs font-bold"
              >
                Salvar Expediente
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
