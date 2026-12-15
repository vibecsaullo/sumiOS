"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
  Phone,
  Mail,
  Video,
  History,
  Briefcase,
  Plus,
  Send,
  Tag,
} from "lucide-react";
import type {
  CrmActivity,
  CrmDeal,
  CrmTimelineEvent,
} from "./types";
import {
  appendCrmTimelineEvent,
  isActivityOverdue,
  loadCrmActivities,
  loadCrmDeals,
  loadCrmTimeline,
  upsertCrmActivity,
  upsertCrmDeal,
} from "@/lib/leads/crm-store";
import { APP_TIMEZONE, formatYmdInTz } from "@/lib/date/timezone";

interface LinkedActivityItem extends CrmActivity {
  fromCalendar?: boolean;
  calendarEventId?: string;
}

function formatTimeInTz(isoOrTime?: string | null, fallback = "09:00"): string {
  if (!isoOrTime) return fallback;
  if (/^\d{2}:\d{2}/.test(isoOrTime)) return isoOrTime.slice(0, 5);
  const d = new Date(isoOrTime);
  if (Number.isNaN(d.getTime())) return fallback;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

interface LeadOperationalPanelProps {
  leadId?: string;
  companyId?: string;
  ownerName?: string;
  clientName?: string;
  leadTitle?: string;
}

type OpTab = "activity" | "timeline" | "deals";
type TimelineFilter = "all" | "note" | "call" | "email" | "message" | "system";

const ACTIVITY_LABELS: Record<CrmActivity["type"], { label: string; icon: React.ReactNode }> = {
  call: { label: "Ligação", icon: <Phone className="w-3.5 h-3.5" /> },
  whatsapp: { label: "WhatsApp", icon: <MessageSquare className="w-3.5 h-3.5" /> },
  email: { label: "E-mail", icon: <Mail className="w-3.5 h-3.5" /> },
  meeting: { label: "Reunião", icon: <Video className="w-3.5 h-3.5" /> },
};

export const LeadOperationalPanel: React.FC<LeadOperationalPanelProps> = ({
  leadId,
  companyId,
  ownerName,
  clientName,
  leadTitle,
}) => {
  const [tab, setTab] = useState<OpTab>("activity");
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [calendarActivities, setCalendarActivities] = useState<LinkedActivityItem[]>([]);
  const [timeline, setTimeline] = useState<CrmTimelineEvent[]>([]);
  const [deals, setDeals] = useState<CrmDeal[]>([]);

  // Nova atividade
  const [actType, setActType] = useState<CrmActivity["type"]>("whatsapp");
  const [actTitle, setActTitle] = useState("");
  const [actDate, setActDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [actTime, setActTime] = useState("10:00");

  // Timeline
  const [tlFilter, setTlFilter] = useState<TimelineFilter>("all");
  const [tlType, setTlType] = useState<"note" | "call" | "email" | "message">("note");
  const [tlText, setTlText] = useState("");

  // Novo negócio
  const [showNewDeal, setShowNewDeal] = useState(false);
  const [dealTitle, setDealTitle] = useState("");
  const [dealAmount, setDealAmount] = useState("");
  const [dealFunnel, setDealFunnel] = useState("Funil Principal");
  const [dealStage, setDealStage] = useState("Proposta");
  const [dealCloseDate, setDealCloseDate] = useState("");

  const refreshData = () => {
    if (!leadId) {
      setActivities([]);
      setTimeline([]);
      setDeals([]);
      return;
    }
    setActivities(loadCrmActivities(leadId));
    setTimeline(loadCrmTimeline(leadId));
    setDeals(loadCrmDeals(leadId));
  };

  useEffect(() => {
    refreshData();
    if (!leadId) {
      setCalendarActivities([]);
      return;
    }
    const ctrl = new AbortController();
    const now = Date.now();
    const startIso = new Date(now - 90 * 86400000).toISOString();
    const endIso = new Date(now + 365 * 86400000).toISOString();
    fetch(
      `/api/calendar/events?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}&leadId=${encodeURIComponent(leadId)}`,
      { cache: "no-store", signal: ctrl.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (ctrl.signal.aborted || !Array.isArray(data?.events)) return;
        const mapped: LinkedActivityItem[] = data.events
          .filter((ev: any) => ev && ev.status !== "cancelled" && ev.status !== "no_show")
          .map((ev: any) => {
            const dueDate = ev.start_at
              ? formatYmdInTz(ev.start_at)
              : (ev.event_date || "").slice(0, 10);
            const dueTime = ev.event_time
              ? String(ev.event_time).slice(0, 5)
              : formatTimeInTz(ev.start_at, "09:00");
            const isDone = Boolean(ev.completed) || ev.status === "completed";
            return {
              id: `cal-${ev.id}`,
              leadId,
              type: "meeting",
              title: ev.title || "Evento no calendário",
              dueDate,
              dueTime,
              status: isDone ? "completed" : "pending",
              completedAt: isDone ? ev.updated_at || ev.end_at : undefined,
              createdAt: ev.created_at || new Date().toISOString(),
              fromCalendar: true,
              calendarEventId: ev.id,
            };
          });
        setCalendarActivities(mapped);
      })
      .catch(() => {});

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId]);

  const mergedActivities = useMemo<LinkedActivityItem[]>(() => {
    const seen = new Set<string>();
    const combined: LinkedActivityItem[] = [];
    for (const cal of calendarActivities) {
      const sig = `${cal.title.trim().toLowerCase()}|${cal.dueDate}|${cal.dueTime}`;
      seen.add(sig);
      combined.push(cal);
    }
    for (const act of activities) {
      const sig = `${act.title.trim().toLowerCase()}|${act.dueDate}|${act.dueTime}`;
      if (seen.has(sig)) continue;
      combined.push(act);
    }
    return combined.sort((a, b) => {
      if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
      return `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`);
    });
  }, [calendarActivities, activities]);

  const pendingActivities = useMemo(
    () => mergedActivities.filter((a) => a.status === "pending"),
    [mergedActivities]
  );
  const hasOverdue = useMemo(
    () => pendingActivities.some((a) => isActivityOverdue(a)),
    [pendingActivities]
  );

  const filteredTimeline = useMemo(() => {
    if (tlFilter === "all") return timeline;
    if (tlFilter === "system") {
      return timeline.filter(
        (e) => e.type === "status_change" || e.type === "owner_change" || e.type === "system"
      );
    }
    return timeline.filter((e) => e.type === tlFilter);
  }, [timeline, tlFilter]);

  if (!leadId) {
    return (
      <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl p-4 text-xs text-[#64748b] space-y-2">
        <p className="font-bold text-[#18181b]">Módulos Operacionais da Ficha</p>
        <p>
          Salve o lead no primeiro passo para habilitar o agendamento de{" "}
          <strong>Próxima Atividade</strong>, registro de{" "}
          <strong>Histórico (Timeline)</strong> e criação de{" "}
          <strong>Negócios / Oportunidades</strong> vinculados.
        </p>
      </div>
    );
  }

  const handleAddActivity = () => {
    if (!actDate || !actTime) return;
    const label = ACTIVITY_LABELS[actType].label;
    upsertCrmActivity(
      {
        leadId,
        type: actType,
        title: actTitle.trim() || `${label} agendada`,
        dueDate: actDate,
        dueTime: actTime,
        status: "pending",
      },
      { clientName, leadTitle }
    );
    appendCrmTimelineEvent({
      leadId,
      type: "system",
      author: ownerName || "Equipe",
      content: `Próxima atividade agendada: ${label} em ${actDate} às ${actTime}.`,
    });
    setActTitle("");
    refreshData();
  };

  const handleCompleteActivity = async (act: LinkedActivityItem) => {
    if (act.fromCalendar && act.calendarEventId) {
      setCalendarActivities((prev) =>
        prev.map((item) =>
          item.calendarEventId === act.calendarEventId
            ? { ...item, status: "completed", completedAt: new Date().toISOString() }
            : item
        )
      );
      try {
        await fetch(`/api/calendar/events/${act.calendarEventId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed: true, status: "completed" }),
        });
      } catch {}
    } else {
      upsertCrmActivity(
        {
          ...act,
          status: "completed",
          completedAt: new Date().toISOString(),
        },
        { clientName, leadTitle }
      );
    }
    appendCrmTimelineEvent({
      leadId,
      type:
        act.type === "meeting"
          ? "note"
          : act.type === "whatsapp"
          ? "message"
          : act.type,
      author: ownerName || "Equipe",
      content: `Atividade concluída: ${act.title} (${act.dueDate} ${act.dueTime}).`,
    });
    refreshData();
  };

  const handleAddTimeline = () => {
    if (!tlText.trim()) return;
    appendCrmTimelineEvent({
      leadId,
      type: tlType,
      author: ownerName || "Equipe",
      content: tlText.trim(),
    });
    setTlText("");
    refreshData();
  };

  const handleAddDeal = () => {
    if (!dealTitle.trim()) return;
    const numericAmount = parseFloat(dealAmount.replace(/\D/g, "")) || 0;
    upsertCrmDeal({
      leadId,
      companyId,
      title: dealTitle.trim(),
      amount: numericAmount,
      funnelName: dealFunnel.trim() || "Funil Principal",
      stageName: dealStage.trim() || "Qualificação",
      status: "open",
      expectedCloseDate: dealCloseDate || undefined,
    });
    appendCrmTimelineEvent({
      leadId,
      type: "system",
      author: ownerName || "Equipe",
      content: `Novo negócio vinculado: ${dealTitle.trim()} (R$ ${numericAmount.toLocaleString("pt-BR")}).`,
    });
    setDealTitle("");
    setDealAmount("");
    setShowNewDeal(false);
    refreshData();
  };

  const handleDealStatus = (deal: CrmDeal, status: CrmDeal["status"]) => {
    upsertCrmDeal({ ...deal, status });
    appendCrmTimelineEvent({
      leadId,
      type: "system",
      author: ownerName || "Equipe",
      content: `Negócio "${deal.title}" marcado como ${
        status === "won" ? "Ganho" : status === "lost" ? "Perdido" : "Aberto"
      }.`,
    });
    refreshData();
  };

  return (
    <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-[24px] p-4 flex flex-col h-full min-h-[420px]">
      {/* Alertas operacionais */}
      <div className="mb-3">
        {hasOverdue ? (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Atividade atrasada! Regularize o próximo contato.</span>
          </div>
        ) : pendingActivities.length === 0 ? (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
            <span>Lead sem próxima atividade agendada.</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Próxima: {pendingActivities[0].fromCalendar ? pendingActivities[0].title : ACTIVITY_LABELS[pendingActivities[0].type].label} em{" "}
              {pendingActivities[0].dueDate.split("-").reverse().join("/")} às {pendingActivities[0].dueTime}
            </span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-xl border border-[#eef0f6] mb-3">
        <button
          type="button"
          onClick={() => setTab("activity")}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
            tab === "activity"
              ? "bg-[#6c63ff] text-white"
              : "text-[#64748b] hover:text-[#18181b]"
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5" />
          <span>Atividade</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("timeline")}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
            tab === "timeline"
              ? "bg-[#6c63ff] text-white"
              : "text-[#64748b] hover:text-[#18181b]"
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Histórico</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("deals")}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
            tab === "deals"
              ? "bg-[#6c63ff] text-white"
              : "text-[#64748b] hover:text-[#18181b]"
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Negócios ({deals.length})</span>
        </button>
      </div>

      {/* 1. PRÓXIMA ATIVIDADE */}
      {tab === "activity" && (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          <div className="bg-white border border-[#eef0f6] rounded-2xl p-3 space-y-2">
            <p className="text-[11px] font-bold text-[#64748b] uppercase">
              Agendar Próxima Atividade
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(ACTIVITY_LABELS) as CrmActivity["type"][]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActType(t)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 border cursor-pointer ${
                    actType === t
                      ? "bg-[#f1effe] border-[#6c63ff] text-[#6c63ff]"
                      : "bg-[#f8f9fc] border-[#eef0f6] text-[#475569]"
                  }`}
                >
                  {ACTIVITY_LABELS[t].icon}
                  <span>{ACTIVITY_LABELS[t].label}</span>
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Assunto (ex: Follow-up da proposta)"
              value={actTitle}
              onChange={(e) => setActTitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={actDate}
                onChange={(e) => setActDate(e.target.value)}
                className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-2.5 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
              />
              <input
                type="time"
                value={actTime}
                onChange={(e) => setActTime(e.target.value)}
                className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-2.5 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
              />
            </div>
            <button
              type="button"
              onClick={handleAddActivity}
              className="w-full py-2 rounded-xl bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agendar Atividade</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
            {mergedActivities.length === 0 ? (
              <p className="text-center text-[11px] text-[#94a3b8] py-4">
                Nenhuma atividade registrada.
              </p>
            ) : (
              mergedActivities.map((a) => {
                const overdue = isActivityOverdue(a);
                return (
                  <div
                    key={a.id}
                    className={`bg-white border rounded-xl p-2.5 text-xs flex items-start justify-between gap-2 ${
                      overdue
                        ? "border-red-200 bg-red-50/40"
                        : a.status === "completed"
                        ? "border-[#eef0f6] opacity-65"
                        : "border-[#eef0f6]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-bold text-[#18181b]">
                        {ACTIVITY_LABELS[a.type].icon}
                        <span className="truncate">{a.title}</span>
                        {a.fromCalendar && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff] text-[9px] font-bold shrink-0">
                            Calendário
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#64748b] mt-0.5">
                        {a.dueDate.split("-").reverse().join("/")} · {a.dueTime}{" "}
                        {overdue && (
                          <span className="text-red-600 font-bold">· Atrasada</span>
                        )}
                      </p>
                    </div>
                    {a.status === "pending" ? (
                      <button
                        type="button"
                        onClick={() => handleCompleteActivity(a)}
                        className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold shrink-0 cursor-pointer"
                      >
                        Concluir
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-emerald-600 shrink-0">
                        Concluída
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 2. HISTÓRICO (TIMELINE) */}
      {tab === "timeline" && (
        <div className="flex-1 flex flex-col gap-2.5 min-h-0">
          <div className="bg-white border border-[#eef0f6] rounded-2xl p-2.5 space-y-2">
            <div className="flex items-center gap-1">
              {(["note", "call", "email", "message"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTlType(t)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                    tlType === t
                      ? "bg-[#6c63ff] text-white"
                      : "bg-[#f8f9fc] text-[#64748b]"
                  }`}
                >
                  {t === "note"
                    ? "Nota"
                    : t === "call"
                    ? "Ligação"
                    : t === "email"
                    ? "E-mail"
                    : "Msg"}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              placeholder="Escreva uma nota (use @usuario para mencionar)..."
              value={tlText}
              onChange={(e) => setTlText(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#6c63ff] resize-none"
            />
            <button
              type="button"
              onClick={handleAddTimeline}
              className="w-full py-1.5 rounded-xl bg-[#18181b] hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>Registrar no Histórico</span>
            </button>
          </div>

          {/* Filtros */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                ["all", "Tudo"],
                ["note", "Notas"],
                ["call", "Ligações"],
                ["email", "E-mails"],
                ["message", "Msgs"],
                ["system", "Sistema"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTlFilter(k)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap cursor-pointer ${
                  tlFilter === k
                    ? "bg-[#6c63ff] text-white"
                    : "bg-white border border-[#eef0f6] text-[#64748b]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 max-h-[260px]">
            {filteredTimeline.length === 0 ? (
              <p className="text-center text-[11px] text-[#94a3b8] py-4">
                Sem registros neste filtro.
              </p>
            ) : (
              filteredTimeline.map((ev) => (
                <div
                  key={ev.id}
                  className="bg-white border border-[#eef0f6] rounded-xl p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[10px] text-[#64748b] mb-1">
                    <span className="font-bold text-[#18181b]">{ev.author}</span>
                    <span>
                      {new Date(ev.createdAt).toLocaleString("pt-BR", {
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-[#334155] whitespace-pre-wrap leading-relaxed">
                    {ev.content}
                  </p>
                  {ev.mentions && ev.mentions.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {ev.mentions.map((m) => (
                        <span
                          key={m}
                          className="px-1.5 py-0.5 rounded bg-[#f1effe] text-[#6c63ff] text-[10px] font-bold"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. NEGÓCIOS / OPORTUNIDADES */}
      {tab === "deals" && (
        <div className="flex-1 flex flex-col gap-2.5 min-h-0">
          <button
            type="button"
            onClick={() => setShowNewDeal((v) => !v)}
            className="w-full py-2 rounded-xl bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[#6c63ff] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showNewDeal ? "Cancelar" : "Novo Negócio / Oportunidade"}</span>
          </button>

          {showNewDeal && (
            <div className="bg-white border border-[#eef0f6] rounded-2xl p-3 space-y-2">
              <input
                type="text"
                placeholder="Nome do negócio (ex: Plano Anual)"
                value={dealTitle}
                onChange={(e) => setDealTitle(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Valor (R$)"
                  value={dealAmount}
                  onChange={(e) => setDealAmount(e.target.value)}
                  className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
                />
                <input
                  type="date"
                  title="Previsão de fechamento"
                  value={dealCloseDate}
                  onChange={(e) => setDealCloseDate(e.target.value)}
                  className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-2.5 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Funil"
                  value={dealFunnel}
                  onChange={(e) => setDealFunnel(e.target.value)}
                  className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
                />
                <input
                  type="text"
                  placeholder="Etapa atual"
                  value={dealStage}
                  onChange={(e) => setDealStage(e.target.value)}
                  className="bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#6c63ff]"
                />
              </div>
              <button
                type="button"
                onClick={handleAddDeal}
                className="w-full py-1.5 rounded-xl bg-[#6c63ff] text-white text-xs font-bold cursor-pointer"
              >
                Criar Negócio
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 max-h-[280px]">
            {deals.length === 0 ? (
              <p className="text-center text-[11px] text-[#94a3b8] py-4">
                Nenhum negócio vinculado a este lead.
              </p>
            ) : (
              deals.map((d) => (
                <div
                  key={d.id}
                  className="bg-white border border-[#eef0f6] rounded-xl p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#18181b] truncate">{d.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        d.status === "won"
                          ? "bg-emerald-100 text-emerald-700"
                          : d.status === "lost"
                          ? "bg-red-100 text-red-700"
                          : "bg-[#f1effe] text-[#6c63ff]"
                      }`}
                    >
                      {d.status === "won" ? "Ganho" : d.status === "lost" ? "Perdido" : "Aberto"}
                    </span>
                  </div>
                  <p className="font-extrabold text-[#18181b]">
                    R$ {d.amount.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-[11px] text-[#64748b] flex items-center gap-1">
                    <Tag className="w-3 h-3" />
                    <span>
                      {d.funnelName} · {d.stageName}
                      {d.expectedCloseDate ? ` · Prev: ${d.expectedCloseDate}` : ""}
                    </span>
                  </p>
                  {d.status === "open" && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDealStatus(d, "won")}
                        className="flex-1 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold cursor-pointer"
                      >
                        Marcar Ganho
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDealStatus(d, "lost")}
                        className="flex-1 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[10px] font-bold cursor-pointer"
                      >
                        Marcar Perdido
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
