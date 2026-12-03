"use client";

import React from "react";
import {
  X,
  Clock,
  Calendar as CalendarIcon,
  User,
  ExternalLink,
  Pencil,
  Trash2,
  Ban,
  Video,
  Briefcase,
} from "lucide-react";
import type {
  CalendarEvent,
  CalendarEventStatus,
} from "./types";
import type { Lead } from "@/components/leads/types";
import { getEventLocalRange } from "@/lib/calendar/layout";
import {
  CALENDAR_STATUS_LIST,
  CALENDAR_TASK_PHASE_META,
  getCalendarStatusMeta,
  getCalendarTaskPhase,
} from "./status-config";
import { OverlayTransition } from "@/components/motion";

interface EventDetailDrawerProps {
  event: CalendarEvent | null;
  linkedLead: Lead | null;
  onClose: () => void;
  onStatusChange: (event: CalendarEvent, nextStatus: CalendarEventStatus) => void;
  onEdit: (event: CalendarEvent) => void;
  onDelete: (id: string) => void;
  onOpenLeadProfile: (lead: Lead) => void;
}

export const EventDetailDrawer: React.FC<EventDetailDrawerProps> = ({
  event,
  linkedLead,
  onClose,
  onStatusChange,
  onEdit,
  onDelete,
  onOpenLeadProfile,
}) => {
  if (!event) return null;

  const isBlock = event.kind === "block";
  const isTask = event.kind === "task";
  const taskPhase = isTask ? getCalendarTaskPhase(event) : null;
  const taskPhaseMeta = taskPhase ? CALENDAR_TASK_PHASE_META[taskPhase] : null;
  const range = getEventLocalRange(event);
  const currentStatusMeta = getCalendarStatusMeta(event.status, event.completed);
  const currentStatus = currentStatusMeta.value;
  const CurrentStatusIcon = currentStatusMeta.icon;

  const dateFmt = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(range.start);
  const startHm = `${String(range.start.getHours()).padStart(2, "0")}:${String(
    range.start.getMinutes()
  ).padStart(2, "0")}`;
  const endHm = `${String(range.end.getHours()).padStart(2, "0")}:${String(
    range.end.getMinutes()
  ).padStart(2, "0")}`;

  return (
    <OverlayTransition isOpen={Boolean(event)} variant="drawer" onClose={onClose} zIndexClass="z-[95]">
      <aside className="relative w-full max-w-md bg-white border-l border-[#eef0f6] shadow-2xl z-10 p-6 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#eef0f6]">
            <div>
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                    isBlock
                      ? "bg-slate-200 text-slate-700"
                      : "bg-[#f1effe] text-[#6c63ff]"
                  }`}
                >
                  {isBlock ? <Ban className="w-3 h-3" /> : <CalendarIcon className="w-3 h-3" />}
                  <span>{isBlock ? "Bloqueio de Horário" : event.category || "Compromisso"}</span>
                </span>
                {!isBlock && !isTask && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${currentStatusMeta.badgeClass}`}
                  >
                    <CurrentStatusIcon className="w-3 h-3" />
                    <span>{currentStatusMeta.label}</span>
                  </span>
                )}
                {isTask && taskPhaseMeta && (
                  <span
                    style={{ backgroundColor: taskPhaseMeta.bg, color: taskPhaseMeta.text }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold"
                  >
                    <span>{taskPhaseMeta.label}</span>
                  </span>
                )}
              </div>
              <h3 className="text-xl font-extrabold text-[#18181b] leading-snug">
                {event.title}
              </h3>
              {event.session_number && event.total_sessions && (
                <p className="text-xs font-bold text-[#6c63ff] mt-0.5">
                  Sessão {event.session_number} de {event.total_sessions}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Data e Horário */}
          <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#18181b] capitalize">
              <CalendarIcon className="w-4 h-4 text-[#6c63ff]" />
              <span>{dateFmt}</span>
            </div>
            <div className="flex items-center gap-2 text-[#475569] font-semibold">
              <Clock className="w-4 h-4 text-[#6c63ff]" />
              <span>
                {startHm} – {endHm}
              </span>
            </div>
            {event.owner_name && (
              <div className="flex items-center gap-2 text-[#475569] font-semibold">
                <User className="w-4 h-4 text-[#6c63ff]" />
                <span>Responsável: {event.owner_name}</span>
              </div>
            )}
            {event.meetingLink && (
              <a
                href={event.meetingLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[#6c63ff] font-bold hover:underline pt-1"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Entrar na reunião</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {/* Ação rápida de fase para Tarefa */}
          {isTask && taskPhaseMeta && (
            <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl p-4 space-y-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748b]">
                Fase da Tarefa
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onStatusChange(event, "scheduled")}
                  className={`py-2.5 px-3 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                    taskPhase !== "completed"
                      ? "bg-[#fafa33] text-[#787100] border-[#e5e515]"
                      : "bg-white text-[#64748b] border-[#eef0f6]"
                  }`}
                >
                  Em andamento
                </button>
                <button
                  type="button"
                  onClick={() => onStatusChange(event, "completed")}
                  className={`py-2.5 px-3 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                    taskPhase === "completed"
                      ? "bg-[#5ee67e] text-[#14532d] border-[#34d399]"
                      : "bg-white text-[#64748b] border-[#eef0f6]"
                  }`}
                >
                  Concluído
                </button>
              </div>
            </div>
          )}

          {/* Troca Rápida de Status */}
          {!isBlock && !isTask && (
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748b]">
                Troca Rápida de Status
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {CALENDAR_STATUS_LIST.map((opt) => {
                  const active = currentStatus === opt.value;
                  const StatusIcon = opt.icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onStatusChange(event, opt.value)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all text-left cursor-pointer flex items-center gap-2 ${
                        active ? opt.buttonActiveClass : opt.buttonIdleClass
                      }`}
                    >
                      <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Perfil do Contato / Lead vinculado */}
          {!isBlock && (event.clientName || linkedLead) && (
            <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl p-4 space-y-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748b] flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-[#6c63ff]" />
                <span>Contato / Lead no CRM</span>
              </p>
              <p className="text-sm font-extrabold text-[#18181b]">
                {linkedLead?.clientName || event.clientName}
              </p>
              {linkedLead ? (
                <>
                  <p className="text-xs text-[#64748b]">
                    {linkedLead.title}
                    {linkedLead.phone ? ` · ${linkedLead.phone}` : ""}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenLeadProfile(linkedLead)}
                    className="w-full py-2 rounded-xl bg-[#18181b] hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Abrir Ficha do Lead</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <p className="text-[11px] text-[#94a3b8]">
                  Contato avulso (sem lead vinculado).
                </p>
              )}
            </div>
          )}

          {/* Notas */}
          {event.notes && (
            <div className="bg-white border border-[#eef0f6] rounded-2xl p-4 text-xs">
              <p className="text-[10.5px] font-bold uppercase text-[#94a3b8] mb-1">
                Observações
              </p>
              <p className="text-[#334155] whitespace-pre-wrap leading-relaxed">
                {event.notes}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-4 border-t border-[#eef0f6] mt-6">
          <button
            type="button"
            onClick={() => onDelete(event.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold text-red-600 hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir</span>
          </button>
          <button
            type="button"
            onClick={() => onEdit(event)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold cursor-pointer shadow-sm"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Editar evento</span>
          </button>
        </div>
      </aside>
    </OverlayTransition>
  );
};
