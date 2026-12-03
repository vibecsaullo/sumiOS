"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Link as LinkIcon,
  Trash2,
  Sparkles,
  Ban,
  Calendar as CalendarIcon,
  Clock,
  ChevronDown,
  Repeat,
  CheckCircle2,
} from "lucide-react";
import type {
  CalendarEvent,
  CalendarEventKind,
  CalendarRecurrence,
} from "./types";
import type { Lead } from "@/components/leads/types";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { PillDropdown } from "@/components/ui/dropdown";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { getEventLocalRange, toLocalDateKey } from "@/lib/calendar/layout";

interface EventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (event: Omit<CalendarEvent, "id"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  eventToEdit?: CalendarEvent | null;
  defaultDate?: string;
  defaultTime?: string;
  defaultDurationMinutes?: number;
  defaultKind?: CalendarEventKind;
  crmLeads?: Lead[];
}

const CATEGORIES = [
  "Reunião",
  "Follow-up",
  "Demonstração",
  "Retorno",
  "Sessão",
  "Entrega",
];

const RECURRENCE_OPTIONS: { label: string; value: CalendarRecurrence }[] = [
  { label: "Não se repete", value: "none" },
  { label: "Todos os dias", value: "daily" },
  { label: "Semanalmente", value: "weekly" },
  { label: "Mensalmente", value: "monthly" },
  { label: "Anualmente", value: "yearly" },
];

export const EVENT_COLORS = [
  { label: "Lavanda", hex: "#6c63ff" },
  { label: "Esmeralda", hex: "#16a34a" },
  { label: "Azul", hex: "#0284c7" },
  { label: "Âmbar", hex: "#f59e0b" },
  { label: "Coral", hex: "#ef4444" },
  { label: "Rosa", hex: "#ec4899" },
  { label: "Grafite", hex: "#18181b" },
];

const TIME_SLOTS: string[] = [];
for (let h = 0; h < 24; h++) {
  for (let m = 0; m < 60; m += 15) {
    TIME_SLOTS.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  }
}

const SumiosTimePicker: React.FC<{
  value: string;
  onChange: (val: string) => void;
}> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <div className="relative w-full" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 bg-[#f8f9fc] border rounded-2xl px-3.5 py-2 text-sm font-bold text-[#18181b] transition-colors cursor-pointer ${
          open ? "border-[#6c63ff] bg-[#f1effe]/40" : "border-[#eef0f6] hover:border-[#d8dce8]"
        }`}
      >
        <span className="flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-[#6c63ff]" />
          <span>{value || "10:00"}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#64748b] transition-transform ${
            open ? "rotate-180 text-[#6c63ff]" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 max-h-56 overflow-y-auto rounded-[20px] p-1.5 shadow-2xl z-[130] bg-white border border-[#eef0f6] space-y-0.5">
          {TIME_SLOTS.map((slot) => {
            const active = slot === value;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => {
                  onChange(slot);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer ${
                  active
                    ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                    : "text-[#475569] hover:bg-[#f4f5f9] hover:text-[#18181b]"
                }`}
              >
                <span>{slot}</span>
                {active && <span className="w-1.5 h-1.5 rounded-full bg-[#6c63ff]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

function addMinutesHm(hm: string, mins: number): string {
  const [h, m] = hm.split(":").map(Number);
  const total = ((h || 0) * 60 + (m || 0) + mins) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export const EventModal: React.FC<EventModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  eventToEdit,
  defaultDate,
  defaultTime = "10:00",
  defaultDurationMinutes = 60,
  defaultKind = "appointment",
  crmLeads = [],
}) => {
  const confirm = useConfirm();
  const [kind, setKind] = useState<CalendarEventKind>("appointment");
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [leadId, setLeadId] = useState<string>("");
  const [ownerName, setOwnerName] = useState("");
  const [category, setCategory] = useState("Reunião");
  const [date, setDate] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("11:00");
  const [recurrence, setRecurrence] = useState<CalendarRecurrence>("none");
  const [recurrenceCount, setRecurrenceCount] = useState(4);
  const [color, setColor] = useState("#6c63ff");
  const [meetingLink, setMeetingLink] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    if (eventToEdit) {
      const range = getEventLocalRange(eventToEdit);
      const sHm = `${String(range.start.getHours()).padStart(2, "0")}:${String(
        range.start.getMinutes()
      ).padStart(2, "0")}`;
      const eHm = `${String(range.end.getHours()).padStart(2, "0")}:${String(
        range.end.getMinutes()
      ).padStart(2, "0")}`;
      setKind(eventToEdit.kind || "appointment");
      setTitle(eventToEdit.title);
      setClientName(eventToEdit.clientName || "");
      setLeadId(eventToEdit.lead_id || "");
      setOwnerName(eventToEdit.owner_name || "");
      setCategory(eventToEdit.category || "Reunião");
      setDate(toLocalDateKey(range.start));
      setAllDay(Boolean(eventToEdit.all_day || (sHm === "00:00" && eHm === "23:59")));
      setStartTime(sHm);
      setEndTime(eHm);
      setRecurrence(eventToEdit.recurrence || "none");
      setRecurrenceCount(eventToEdit.total_sessions || 4);
      setColor(eventToEdit.color || "#6c63ff");
      setMeetingLink(eventToEdit.meetingLink || "");
      setNotes(eventToEdit.notes || "");
    } else {
      const initStart = defaultTime || "10:00";
      setKind(defaultKind);
      setTitle(defaultKind === "block" ? "Horário Bloqueado" : "");
      setClientName("");
      setLeadId("");
      setOwnerName("");
      setCategory(defaultKind === "block" ? "Bloqueio" : "Reunião");
      setDate(defaultDate || toLocalDateKey(new Date()));
      setAllDay(false);
      setStartTime(initStart);
      setEndTime(addMinutesHm(initStart, defaultDurationMinutes || 60));
      setRecurrence("none");
      setRecurrenceCount(4);
      setColor(defaultKind === "block" ? "#18181b" : "#6c63ff");
      setMeetingLink("");
      setNotes("");
    }
  }, [eventToEdit, defaultDate, defaultTime, defaultDurationMinutes, defaultKind, isOpen]);

  if (!isOpen) return null;

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime(nextStart);
    if (nextStart >= endTime) {
      setEndTime(addMinutesHm(nextStart, 60));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    if (kind === "appointment" && !clientName.trim()) return;

    const sTime = allDay ? "00:00" : startTime || "10:00";
    const eTime = allDay
      ? "23:59"
      : kind === "task"
      ? addMinutesHm(sTime, 30)
      : endTime > sTime
      ? endTime
      : addMinutesHm(sTime, 30);
    const startLocal = new Date(`${date}T${sTime}:00`);
    const endLocal = new Date(`${date}T${eTime}:00`);

    onSave({
      id: eventToEdit?.id,
      title: title.trim(),
      clientName:
        kind === "block"
          ? "Bloqueio de Agenda"
          : kind === "task"
          ? clientName.trim() || "Tarefa"
          : clientName.trim(),
      type: "meeting",
      date,
      time: sTime,
      start_at: startLocal.toISOString(),
      end_at: endLocal.toISOString(),
      kind,
      status: eventToEdit?.status || "scheduled",
      category: kind === "block" ? "Bloqueio" : kind === "task" ? "Tarefa" : category,
      owner_name: ownerName.trim(),
      lead_id: kind === "appointment" && leadId ? leadId : null,
      all_day: allDay,
      color,
      recurrence: !eventToEdit ? recurrence : eventToEdit.recurrence,
      recurrence_count: !eventToEdit && recurrence !== "none" ? recurrenceCount : undefined,
      total_sessions:
        !eventToEdit && recurrence !== "none" ? recurrenceCount : eventToEdit?.total_sessions,
      meetingLink: kind === "appointment" ? meetingLink.trim() || undefined : undefined,
      notes: notes.trim() || undefined,
      completed: eventToEdit?.completed ?? false,
    });

    onClose();
  };

  const handleGenerateMeet = () => {
    const randomCode =
      Math.random().toString(36).substring(2, 5) +
      "-" +
      Math.random().toString(36).substring(2, 6) +
      "-" +
      Math.random().toString(36).substring(2, 5);
    setMeetingLink(`https://meet.google.com/${randomCode}`);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-lg bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-7 shadow-2xl z-10 animate-scale-in max-h-[90dvh] overflow-y-auto no-scrollbar text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
              {eventToEdit
                ? "Editar evento"
                : kind === "block"
                ? "Bloquear horário"
                : kind === "task"
                ? "Nova tarefa"
                : "Novo compromisso"}
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Validação anti-conflito automática no servidor em UTC.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          {!eventToEdit && (
            <div className="grid grid-cols-3 gap-1.5 bg-[#f4f5f9] p-1 rounded-full border border-[#eef0f6]">
              <button
                type="button"
                onClick={() => {
                  setKind("appointment");
                  if (title === "Horário Bloqueado") setTitle("");
                }}
                className={`py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  kind === "appointment"
                    ? "bg-[#6c63ff] text-white shadow-sm"
                    : "text-[#64748b]"
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>Compromisso</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setKind("task");
                  if (title === "Horário Bloqueado") setTitle("");
                }}
                className={`py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  kind === "task"
                    ? "bg-[#5ee67e] text-[#14532d] shadow-sm"
                    : "text-[#64748b]"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Tarefa</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setKind("block");
                  if (!title.trim()) setTitle("Horário Bloqueado");
                }}
                className={`py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  kind === "block"
                    ? "bg-[#18181b] text-white shadow-sm"
                    : "text-[#64748b]"
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Bloqueio</span>
              </button>
            </div>
          )}

          {/* Título */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
              {kind === "block"
                ? "Motivo do Bloqueio *"
                : kind === "task"
                ? "Nome da Tarefa *"
                : "Título do Compromisso *"}
            </label>
            <input
              type="text"
              required
              placeholder={
                kind === "block"
                  ? "ex: Almoço, Foco, Indisponível"
                  : kind === "task"
                  ? "ex: Enviar proposta, Revisar contrato"
                  : "ex: Demonstração SumiOS, Reunião de Alinhamento"
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-2.5 text-sm text-[#18181b] outline-none"
            />
          </div>

          {kind === "appointment" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Contato / Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Nome do cliente"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Vincular Lead (CRM)
                  </label>
                  <PillDropdown
                    label="Sem vínculo"
                    value={leadId}
                    align="left"
                    onChange={(id) => {
                      setLeadId(id);
                      const found = crmLeads.find((l) => l.id === id);
                      if (found && !clientName.trim()) {
                        setClientName(found.clientName || found.title);
                      }
                      if (found?.ownerName && !ownerName.trim()) {
                        setOwnerName(found.ownerName);
                      }
                    }}
                    className="w-full justify-between"
                    options={[
                      { label: "Sem vínculo", value: "" },
                      ...crmLeads.slice(0, 50).map((l) => ({
                        label: `${l.clientName || l.title}`,
                        value: l.id,
                      })),
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Categoria
                  </label>
                  <PillDropdown
                    label={category}
                    value={category}
                    align="left"
                    onChange={setCategory}
                    className="w-full justify-between"
                    options={CATEGORIES.map((c) => ({ label: c, value: c }))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Responsável
                  </label>
                  <input
                    type="text"
                    placeholder="ex: Saullo"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-2 text-sm outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {/* Data + Toggle O Dia Todo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                Data *
              </label>
              <DatePicker value={date} onChange={(val) => setDate(val)} />
            </div>
            <button
              type="button"
              onClick={() => setAllDay((v) => !v)}
              className={`w-full py-2.5 px-4 rounded-2xl border text-xs font-bold flex items-center justify-between cursor-pointer transition-colors ${
                allDay
                  ? "bg-[#f1effe] border-[#6c63ff] text-[#6c63ff]"
                  : "bg-[#f8f9fc] border-[#eef0f6] text-[#475569]"
              }`}
            >
              <span>O dia todo</span>
              <span
                className={`w-8 h-4 rounded-full p-0.5 transition-colors ${
                  allDay ? "bg-[#6c63ff]" : "bg-slate-300"
                }`}
              >
                <span
                  className={`block w-3 h-3 rounded-full bg-white transition-transform ${
                    allDay ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Horário de Início e Fim / Hora limite da Tarefa */}
          {!allDay && (
            kind === "task" ? (
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                  Deve estar pronta às (Horário limite) *
                </label>
                <SumiosTimePicker value={startTime} onChange={handleStartTimeChange} />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Início
                  </label>
                  <SumiosTimePicker value={startTime} onChange={handleStartTimeChange} />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Fim
                  </label>
                  <SumiosTimePicker value={endTime} onChange={setEndTime} />
                </div>
              </div>
            )
          )}

          {/* Recorrência estilo Google Calendar */}
          {!eventToEdit && kind === "appointment" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div className={recurrence !== "none" ? "sm:col-span-2" : "sm:col-span-3"}>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                  Repetição
                </label>
                <PillDropdown
                  label="Não se repete"
                  value={recurrence}
                  align="left"
                  icon={<Repeat className="w-3.5 h-3.5" />}
                  onChange={(v) => setRecurrence(v as CalendarRecurrence)}
                  className="w-full justify-between"
                  options={RECURRENCE_OPTIONS}
                />
              </div>
              {recurrence !== "none" && (
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
                    Repetições
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={recurrenceCount}
                    onChange={(e) =>
                      setRecurrenceCount(Math.max(2, Math.min(24, Number(e.target.value) || 2)))
                    }
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl px-3 py-2 text-xs font-extrabold text-center outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* Cor do Card */}
          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Cor do Card
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {EVENT_COLORS.map((c) => {
                const selected = color === c.hex;
                return (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    onClick={() => setColor(c.hex)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      selected ? "scale-110 ring-2 ring-offset-2 ring-[#18181b]" : "hover:scale-105"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          </div>

          {kind === "appointment" && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                  Link da Reunião (Opcional)
                </label>
                <button
                  type="button"
                  onClick={handleGenerateMeet}
                  className="text-[11px] font-bold text-[#6c63ff] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Gerar Google Meet</span>
                </button>
              </div>
              <div className="relative">
                <LinkIcon className="w-3.5 h-3.5 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  placeholder="https://meet.google.com/..."
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl pl-10 pr-4 py-2 text-sm outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1">
              Observações
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-2 text-sm outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#eef0f6]">
            {eventToEdit && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: "Excluir evento?",
                    description: "Tem certeza que deseja excluir este registro?",
                    tone: "danger",
                    confirmLabel: "Excluir",
                  });
                  if (ok) {
                    onDelete(eventToEdit.id);
                    onClose();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-full cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full bg-[#f4f5f9] text-xs font-bold text-[#64748b] cursor-pointer"
              >
                Cancelar
              </button>
              <Button type="submit" size="sm" className="rounded-full px-6 py-2 text-xs font-bold">
                {eventToEdit ? "Salvar alterações" : "Confirmar"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
