"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Video,
  Download,
  Calendar as CalendarIcon,
  Plus,
  User,
  ExternalLink,
  CheckCircle2,
  Circle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { CalendarEvent } from "@/components/calendario/types";
import { EventModal } from "@/components/calendario/event-modal";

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

const DEFAULT_EVENTS: CalendarEvent[] = [
  {
    id: "evt-1",
    title: "Alinhamento de Escopo & Wireframes",
    clientName: "Studio Lumina",
    type: "call",
    date: "2026-10-16",
    time: "14:00",
    meetingLink: "https://meet.google.com/lum-ina-xyz",
    notes: "Apresentar primeira versão da navegação e validar as telas de login.",
    completed: false,
  },
  {
    id: "evt-2",
    title: "Entrega do Design System v1",
    clientName: "VibeCoder Lab",
    type: "delivery",
    date: "2026-10-17",
    time: "16:30",
    notes: "Exportar tokens e componentes principais no Figma.",
    completed: false,
  },
  {
    id: "evt-3",
    title: "Call de Demonstração e Fechamento",
    clientName: "Juliana Rocha",
    type: "call",
    date: "2026-10-20",
    time: "10:30",
    meetingLink: "https://meet.google.com/jul-b2b-meet",
    notes: "Demonstrar protótipo navegável do e-commerce B2B.",
    completed: false,
  },
  {
    id: "evt-4",
    title: "Vencimento da Parcela Final (R$ 3.000)",
    clientName: "Studio Lumina",
    type: "payment",
    date: "2026-10-30",
    time: "18:00",
    notes: "Conferir comprovante Pix ou link de pagamento SumiOS.",
    completed: false,
  },
];

function getLocalTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function CalendarioPage() {
  const today = useMemo(() => new Date(), []);
  const [currentMonthIndex, setCurrentMonthIndex] = useState(() => new Date().getMonth());
  const currentMonth = MONTHS[currentMonthIndex];
  const todayDateString = useMemo(() => getLocalTodayDateString(), []);
  const todayWeekdayLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "long" })
    .format(today)
    .replace("-feira", "")
    .toUpperCase();
  const todayDayNumber = today.getDate();
  const todayMonthShort = new Intl.DateTimeFormat("pt-BR", { month: "short" })
    .format(today)
    .replace(".", "")
    .toUpperCase();

  const [events, setEvents] = useState<CalendarEvent[]>(DEFAULT_EVENTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("todos");
  const [paymentFilter, setPaymentFilter] = useState("todos");

  // Modal State
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [selectedDateForNewEvent, setSelectedDateForNewEvent] = useState<string>(() =>
    getLocalTodayDateString()
  );

  // Load from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("@sumios:calendar-events-v2");
      if (saved) {
        setEvents(JSON.parse(saved));
      }
    } catch (e) {
      console.error("Erro ao carregar eventos do calendário:", e);
    }
  }, []);

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("@sumios:calendar-events-v2", JSON.stringify(events));
    } catch (e) {
      console.error(e);
    }
  }, [events]);

  // Navigate Months
  const handlePrevMonth = () => {
    setCurrentMonthIndex((prev) => (prev === 0 ? 11 : prev - 1));
  };

  const handleNextMonth = () => {
    setCurrentMonthIndex((prev) => (prev === 11 ? 0 : prev + 1));
  };

  // Filtered Events
  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      const matchesSearch =
        evt.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        evt.clientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (evt.notes && evt.notes.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesType =
        typeFilter === "todos" || evt.type === typeFilter;

      const matchesPayment =
        paymentFilter === "todos" ||
        (paymentFilter === "pago" && evt.completed) ||
        (paymentFilter === "pendente" && !evt.completed);

      return matchesSearch && matchesType && matchesPayment;
    });
  }, [events, searchQuery, typeFilter, paymentFilter]);

  // Today's Events
  const todayEvents = useMemo(() => {
    return filteredEvents.filter((evt) => evt.date === todayDateString);
  }, [filteredEvents, todayDateString]);

  // Future Events Grouped by Date
  const futureEventsByDate = useMemo(() => {
    const future = filteredEvents.filter((evt) => evt.date > todayDateString);

    future.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.time.localeCompare(b.time);
    });

    const groups: { [date: string]: CalendarEvent[] } = {};
    future.forEach((evt) => {
      if (!groups[evt.date]) groups[evt.date] = [];
      groups[evt.date].push(evt);
    });

    return Object.entries(groups).map(([date, items]) => ({
      date,
      items,
    }));
  }, [filteredEvents, todayDateString]);

  // Mascot Message Calculation
  const mascotMessage = useMemo(() => {
    const todayCalls = todayEvents.filter((e) => e.type === "call").length;
    const todayDeliveries = todayEvents.filter((e) => e.type === "delivery").length;

    if (todayCalls === 0 && todayDeliveries === 0) {
      return {
        tag: "ESTA SEMANA",
        text: "Semana limpa. Dia bom pra produzir e desenhar.",
      };
    }

    const parts = [];
    if (todayCalls > 0) parts.push(`${todayCalls} ${todayCalls === 1 ? "call marcada" : "calls marcadas"}`);
    if (todayDeliveries > 0) parts.push(`${todayDeliveries} ${todayDeliveries === 1 ? "entrega de projeto" : "entregas de projeto"}`);

    return {
      tag: "HOJE",
      text: `${parts.join(" e ")}. Foco nas entregas!`,
    };
  }, [todayEvents]);

  // Event Handlers
  const handleSaveEvent = (data: Omit<CalendarEvent, "id"> & { id?: string }) => {
    if (data.id) {
      setEvents((prev) =>
        prev.map((e) => (e.id === data.id ? { ...e, ...data } : e))
      );
    } else {
      const newEvt: CalendarEvent = {
        id: `evt-${Date.now()}`,
        title: data.title,
        clientName: data.clientName,
        type: data.type,
        date: data.date,
        time: data.time,
        meetingLink: data.meetingLink,
        notes: data.notes,
        completed: false,
      };
      setEvents((prev) => [...prev, newEvt]);
    }
  };

  const handleDeleteEvent = (id: string) => {
    setEvents((prev) => prev.filter((e) => e.id !== id));
  };

  const handleToggleComplete = (id: string) => {
    setEvents((prev) =>
      prev.map((e) => (e.id === id ? { ...e, completed: !e.completed } : e))
    );
  };

  const handleExportPDF = () => {
    window.print();
  };

  // Helper formatting dates in Portuguese
  const formatDateHeader = (dateStr: string) => {
    const [year, month, day] = dateStr.split("-").map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString("pt-BR", { weekday: "long" }).toUpperCase();
    const monthName = d.toLocaleDateString("pt-BR", { month: "short" }).toUpperCase().replace(".", "");

    return {
      weekday,
      day: day.toString().padStart(2, "0"),
      month: monthName,
      fullFormatted: d.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    };
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12 select-none">
      {/* 1. Header & Controles de Ação Rápida */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2">
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8] block">
            {events.length} {events.length === 1 ? "COMPROMISSO" : "COMPROMISSOS"} NO MÊS
          </span>
          <h1 className="text-[34px] font-extrabold text-[#18181b] tracking-tight leading-tight font-display mt-0.5">
            Calendário
          </h1>
          <p className="text-xs sm:text-[14px] text-[#64748b] mt-1 font-medium">
            Tudo que tem data, dia a dia.
          </p>
        </div>

        {/* Barra de Ações Rápidas */}
        <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
          <Button
            variant="primary"
            icon={<Video className="w-4 h-4 text-white" strokeWidth={2} />}
            onClick={() => {
              setEditingEvent(null);
              setSelectedDateForNewEvent(todayDateString);
              setIsEventModalOpen(true);
            }}
          >
            + Marcar call
          </Button>

          <Button
            variant="secondary"
            icon={<Download className="w-4 h-4 text-[#475569]" strokeWidth={1.8} />}
            onClick={handleExportPDF}
          >
            Baixar o mês em PDF
          </Button>
        </div>
      </div>

      {/* Barra de Filtros & Navegador de Mês */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 py-3 border-y border-[#eef0f6]">
        {/* Navegador de Mês */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="w-8 h-8 rounded-full bg-white border border-[#eef0f6] hover:bg-[#f4f5f9] flex items-center justify-center text-[#18181b] transition-colors cursor-pointer shadow-2xs"
            title="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={2} />
          </button>
          <span className="text-lg font-extrabold text-[#18181b] capitalize min-w-[90px] text-center font-display">
            {currentMonth}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            className="w-8 h-8 rounded-full bg-white border border-[#eef0f6] hover:bg-[#f4f5f9] flex items-center justify-center text-[#18181b] transition-colors cursor-pointer shadow-2xs"
            title="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Filtros em Pílula */}
        <div className="flex items-center gap-2.5 flex-wrap flex-1 max-w-2xl justify-end">
          <div className="w-56 sm:w-64">
            <Input
              isSearch
              placeholder="Buscar cliente ou compromisso..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <PillDropdown
            label="Todos os tipos"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { label: "Todos os tipos", value: "todos" },
              { label: "Calls com clientes", value: "call" },
              { label: "Entregas de projetos", value: "delivery" },
              { label: "Reuniões", value: "meeting" },
              { label: "Pagamentos", value: "payment" },
            ]}
          />

          <PillDropdown
            label="Status"
            value={paymentFilter}
            onChange={setPaymentFilter}
            options={[
              { label: "Todos os status", value: "todos" },
              { label: "Concluídos", value: "pago" },
              { label: "Pendentes", value: "pendente" },
            ]}
          />
        </div>
      </div>

      {/* 2. Mensagem Contextual Diária (Mascote) */}
      <div className="flex items-center gap-3 px-1 py-1">
        <div className="w-8 h-8 rounded-full bg-[#f1effe] border border-[#e5e0fe] flex items-center justify-center text-[#6c63ff] font-bold text-xs shrink-0 shadow-2xs">
          (•‿•)
        </div>
        <div>
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8] block">
            {mascotMessage.tag}
          </span>
          <p className="text-xs sm:text-[13px] text-[#18181b] font-semibold">
            {mascotMessage.text}
          </p>
        </div>
      </div>

      {/* 3. Bloco Temporal do Dia ("Hoje" - Signature Card Lavanda Pastel) */}
      <section>
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 sm:gap-8 rounded-[28px] p-6 sm:p-7 bg-[#ece8fd] text-[#1e1b4b] border border-[#ddd6fe] shadow-sm transition-all hover:shadow-md">
          {/* Bloco de Data à Esquerda */}
          <div className="flex sm:flex-col items-center justify-center sm:pr-8 sm:border-r border-[#4c1d95]/15 min-w-[95px] gap-3 sm:gap-0 shrink-0">
            <span className="text-[11px] font-bold uppercase tracking-widest opacity-70">
              {todayWeekdayLabel}
            </span>
            <span className="font-display text-[46px] sm:text-[50px] font-extrabold leading-none my-0.5">
              {todayDayNumber}
            </span>
            <span className="text-[12px] font-bold uppercase tracking-wider opacity-70">
              {todayMonthShort}
            </span>
            <span className="sm:mt-2 px-3 py-0.5 rounded-full text-[10px] font-extrabold bg-[#6c63ff] text-white shadow-sm tracking-wider">
              HOJE
            </span>
          </div>

          {/* Conteúdo do Dia à Direita */}
          <div className="flex-1 min-w-0 w-full">
            {todayEvents.length === 0 ? (
              <div>
                <p className="text-[16px] sm:text-[17px] font-semibold leading-relaxed">
                  Nada marcado hoje. Bom dia pra adiantar o que vem.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEvent(null);
                      setSelectedDateForNewEvent(todayDateString);
                      setIsEventModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#6c63ff] text-white hover:bg-[#5a52e0] transition-all shadow-sm active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
                    <span>Marcar call para hoje</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-xs font-bold uppercase tracking-wider opacity-75">
                    {todayEvents.length} {todayEvents.length === 1 ? "compromisso hoje" : "compromissos hoje"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEvent(null);
                      setSelectedDateForNewEvent(todayDateString);
                      setIsEventModalOpen(true);
                    }}
                    className="text-xs font-bold underline hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    + Adicionar
                  </button>
                </div>

                {todayEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-3.5 rounded-[20px] bg-white/85 hover:bg-white border border-[#4c1d95]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all text-[#1e1b4b] shadow-2xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-display font-extrabold text-sm px-2.5 py-1 rounded-full bg-[#ece8fd] text-[#6c63ff] shrink-0">
                        {evt.time}
                      </span>
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold truncate">
                          {evt.title}
                        </h4>
                        <p className="text-xs text-[#475569] truncate">
                          {evt.clientName}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {evt.meetingLink && (
                        <a
                          href={evt.meetingLink}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#6c63ff] text-white hover:bg-[#5a52e0] transition-all flex items-center gap-1.5 shadow-sm"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Abrir Meet</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleComplete(evt.id)}
                        className="w-8 h-8 rounded-full bg-[#ece8fd] hover:bg-[#ddd6fe] flex items-center justify-center transition-colors cursor-pointer"
                        title={evt.completed ? "Desmarcar" : "Concluir"}
                      >
                        {evt.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
                        ) : (
                          <Circle className="w-4 h-4 opacity-50" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Visualização dos Dias Seguintes */}
      <section className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xl font-extrabold text-[#18181b] tracking-tight">
            Próximos dias
          </h2>
          <span className="text-xs text-[#64748b] font-semibold">
            Linha do tempo cronológica
          </span>
        </div>

        {futureEventsByDate.length === 0 ? (
          <div className="rounded-[24px] p-8 bg-white border border-[#eef0f6] text-center text-[#64748b] shadow-sm">
            <CalendarIcon className="w-8 h-8 mx-auto mb-2 text-[#94a3b8]" />
            <p className="text-sm font-bold text-[#18181b]">Nenhum compromisso futuro agendado</p>
            <p className="text-xs text-[#64748b] mt-0.5">
              Use o botão &ldquo;+ Marcar call&rdquo; para planejar sua semana.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {futureEventsByDate.map((group) => {
              const header = formatDateHeader(group.date);

              return (
                <div
                  key={group.date}
                  className="rounded-[24px] p-5 sm:p-6 bg-white border border-[#eef0f6] shadow-sm hover:border-[#d8dce8] transition-all"
                >
                  {/* Cabeçalho da Data */}
                  <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-[#f1effe] border border-[#e5e0fe] flex flex-col items-center justify-center font-display leading-none">
                        <span className="text-[9.5px] font-bold text-[#6c63ff] uppercase">
                          {header.month}
                        </span>
                        <span className="text-sm font-black text-[#18181b]">
                          {header.day}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm sm:text-base font-extrabold text-[#18181b] capitalize">
                          {header.fullFormatted}
                        </h3>
                        <p className="text-xs text-[#64748b]">
                          {group.items.length} {group.items.length === 1 ? "compromisso agendado" : "compromissos agendados"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingEvent(null);
                        setSelectedDateForNewEvent(group.date);
                        setIsEventModalOpen(true);
                      }}
                      className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Adicionar</span>
                    </button>
                  </div>

                  {/* Lista de Eventos do Dia */}
                  <div className="divide-y divide-[#eef0f6] pt-2">
                    {group.items.map((item) => {
                      const isCall = item.type === "call";
                      const isDelivery = item.type === "delivery";
                      const isPayment = item.type === "payment";

                      return (
                        <div
                          key={item.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group/item hover:bg-[#f8f9fc] px-2 rounded-[16px] transition-colors"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            {/* Checkbox / Botão de Conclusão */}
                            <button
                              type="button"
                              onClick={() => handleToggleComplete(item.id)}
                              className="mt-0.5 text-[#94a3b8] hover:text-[#6c63ff] transition-colors cursor-pointer"
                              title={item.completed ? "Desmarcar" : "Concluir compromisso"}
                            >
                              {item.completed ? (
                                <CheckCircle2 className="w-5 h-5 text-[#16a34a]" />
                              ) : (
                                <Circle className="w-5 h-5" />
                              )}
                            </button>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-display font-bold text-xs text-[#18181b] bg-[#f4f5f9] px-2.5 py-0.5 rounded-full">
                                  {item.time}
                                </span>

                                <span
                                  className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${
                                    isCall
                                      ? "bg-[#ece8fd] text-[#4c1d95]"
                                      : isDelivery
                                      ? "bg-[#d8f3e5] text-[#14532d]"
                                      : isPayment
                                      ? "bg-[#ffe9a8] text-[#78350f]"
                                      : "bg-[#cff0f8] text-[#0c4a6e]"
                                  }`}
                                >
                                  {isCall
                                    ? "Call"
                                    : isDelivery
                                    ? "Entrega"
                                    : isPayment
                                    ? "Pagamento"
                                    : "Reunião"}
                                </span>

                                <h4
                                  className={`text-sm font-bold truncate ${
                                    item.completed
                                      ? "line-through text-[#94a3b8]"
                                      : "text-[#18181b]"
                                  }`}
                                >
                                  {item.title}
                                </h4>
                              </div>

                              <p className="text-xs text-[#64748b] mt-0.5 flex items-center gap-1.5 font-medium">
                                <User className="w-3 h-3 text-[#94a3b8]" />
                                <span>{item.clientName}</span>
                              </p>

                              {item.notes && (
                                <p className="text-[11.5px] text-[#64748b] mt-1 line-clamp-1">
                                  {item.notes}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Ações do Evento */}
                          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                            {item.meetingLink && (
                              <a
                                href={item.meetingLink}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#f1effe] hover:bg-[#6c63ff] text-[#6c63ff] hover:text-white transition-colors flex items-center gap-1.5"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Meet</span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setEditingEvent(item);
                                setIsEventModalOpen(true);
                              }}
                              className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                              title="Editar evento"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal de Agendamento */}
      <EventModal
        isOpen={isEventModalOpen}
        onClose={() => setIsEventModalOpen(false)}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
        eventToEdit={editingEvent}
        defaultDate={selectedDateForNewEvent}
      />
    </div>
  );
}
