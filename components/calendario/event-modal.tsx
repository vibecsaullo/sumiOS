"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Video,
  Link as LinkIcon,
  Trash2,
  Package,
  Users,
  DollarSign,
  Sparkles,
} from "lucide-react";
import { CalendarEvent } from "./types";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface EventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (event: Omit<CalendarEvent, "id"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  eventToEdit?: CalendarEvent | null;
  defaultDate?: string;
}

const EVENT_TYPES = [
  { id: "call", label: "Call com Cliente", icon: Video },
  { id: "delivery", label: "Entrega de Projeto", icon: Package },
  { id: "meeting", label: "Reunião de Alinhamento", icon: Users },
  { id: "payment", label: "Vencimento / Parcela", icon: DollarSign },
];

const CLIENT_SUGGESTIONS = [
  "Studio Lumina",
  "Juliana Rocha",
  "Marcos Andrade",
  "Nexura Tech",
];

export const EventModal: React.FC<EventModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  eventToEdit,
  defaultDate,
}) => {
  const confirm = useConfirm();
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [type, setType] = useState<"call" | "delivery" | "meeting" | "payment">("call");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("14:00");
  const [meetingLink, setMeetingLink] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (eventToEdit) {
      setTitle(eventToEdit.title);
      setClientName(eventToEdit.clientName);
      setType(eventToEdit.type);
      setDate(eventToEdit.date);
      setTime(eventToEdit.time);
      setMeetingLink(eventToEdit.meetingLink || "");
      setNotes(eventToEdit.notes || "");
    } else {
      setTitle("");
      setClientName("");
      setType("call");
      const d = new Date();
      const fallbackToday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      setDate(defaultDate || fallbackToday);
      setTime("14:00");
      setMeetingLink("");
      setNotes("");
    }
  }, [eventToEdit, defaultDate, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !clientName.trim() || !date) return;

    onSave({
      id: eventToEdit?.id,
      title: title.trim(),
      clientName: clientName.trim(),
      type,
      date,
      time: time || "10:00",
      meetingLink: meetingLink.trim() || undefined,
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

      <div className="relative w-[calc(100vw-24px)] max-w-lg bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in max-h-[90dvh] overflow-y-auto no-scrollbar text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center shadow-2xs">
              <Video className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                {eventToEdit ? "Editar compromisso" : "Marcar Call / Prazo"}
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Organize sua agenda e sincronize reuniões com clientes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          {/* Tipo de Compromisso */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-2">
              Tipo de Evento
            </label>
            <div className="grid grid-cols-2 gap-2">
              {EVENT_TYPES.map((t) => {
                const Icon = t.icon;
                const isSelected = type === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setType(t.id as any)}
                    className={`flex items-center gap-2 p-2.5 rounded-full text-xs font-semibold border transition-all text-left cursor-pointer ${
                      isSelected
                        ? "bg-[#6c63ff] text-white border-[#6c63ff] shadow-sm"
                        : "bg-[#f8f9fc] text-[#475569] border-[#eef0f6] hover:text-[#18181b] hover:border-[#d8dce8]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Título do Evento */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Assunto / Título *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Alinhamento de Escopo, Apresentação da Fase 1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          {/* Cliente Associado */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Cliente / Contato *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Studio Lumina"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all mb-2"
            />
            {/* Sugestões rápidas de clientes */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#94a3b8] mr-1">Sugestões:</span>
              {CLIENT_SUGGESTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setClientName(c)}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] border border-[#eef0f6] transition-colors cursor-pointer"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Data e Horário */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Data *
              </label>
              <DatePicker value={date} onChange={setDate} />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Horário *
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
            </div>
          </div>

          {/* Link da Call */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider">
                Link da Reunião (Google Meet / Zoom)
              </label>
              <button
                type="button"
                onClick={handleGenerateMeet}
                className="text-[11px] font-bold text-[#6c63ff] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Gerar Meet</span>
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs text-[#94a3b8]">
                <LinkIcon className="w-3.5 h-3.5" />
              </span>
              <input
                type="url"
                placeholder="https://meet.google.com/abc-defg-hij"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
            </div>
          </div>

          {/* Notas da Call */}
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Pauta ou Observações (Opcional)
            </label>
            <textarea
              rows={2}
              placeholder="ex: Apresentar opções de navegação e colher feedback sobre a tipografia."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-[20px] p-4 text-xs sm:text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-between gap-3">
            {eventToEdit && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: "Tem certeza?",
                    description: "Deseja realmente excluir este evento?",
                    confirmLabel: "Sim, excluir",
                  });
                  if (ok) {
                    onDelete(eventToEdit.id);
                    onClose();
                  }
                }}
                className="text-xs font-semibold text-red-600 hover:underline flex items-center gap-1.5 px-3 py-2 rounded-full hover:bg-red-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} type="button">
                Cancelar
              </Button>
              <Button variant="primary" size="sm" type="submit">
                {eventToEdit ? "Salvar alterações" : "Confirmar agendamento"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
