"use client";

import React, { useState } from "react";
import { Users, Plus, CalendarPlus, X, Trash2 } from "lucide-react";
import type { WaitlistItem } from "./types";
import type { Lead } from "@/components/leads/types";
import { PillDropdown } from "@/components/ui/dropdown";

interface WaitlistDrawerProps {
  isOpen: boolean;
  items: WaitlistItem[];
  crmLeads: Lead[];
  onClose: () => void;
  onAdd: (payload: {
    lead_id?: string | null;
    client_name: string;
    contact_phone?: string;
    preferred_owner_name?: string;
    category: string;
    desired_window: string;
    notes?: string;
  }) => Promise<void>;
  onSchedule: (item: WaitlistItem) => void;
  onDismiss: (id: string) => void;
}

const CATEGORIES = ["Reunião", "Follow-up", "Demonstração", "Retorno", "Sessão"];
const WINDOWS = ["Manhã", "Tarde", "Noite", "Qualquer horário"];

export const WaitlistDrawer: React.FC<WaitlistDrawerProps> = ({
  isOpen,
  items,
  crmLeads,
  onClose,
  onAdd,
  onSchedule,
  onDismiss,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [leadId, setLeadId] = useState("");
  const [clientName, setClientName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [preferredOwner, setPreferredOwner] = useState("");
  const [category, setCategory] = useState("Reunião");
  const [desiredWindow, setDesiredWindow] = useState("Qualquer horário");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    try {
      await onAdd({
        lead_id: leadId || null,
        client_name: clientName.trim(),
        contact_phone: contactPhone.trim(),
        preferred_owner_name: preferredOwner.trim(),
        category,
        desired_window: desiredWindow,
        notes: notes.trim(),
      });
      setClientName("");
      setContactPhone("");
      setPreferredOwner("");
      setNotes("");
      setLeadId("");
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex justify-end">
      <div
        className="fixed inset-0 bg-[#1e1f26]/35 backdrop-blur-xs"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-md bg-white border-l border-[#eef0f6] shadow-2xl z-10 p-5 flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
          <h3 className="text-sm font-extrabold text-[#18181b] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#6c63ff]" />
            <span>Lista de Espera ({items.length})</span>
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-[#6c63ff] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showForm ? "Cancelar" : "Adicionar"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="mt-3 p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] space-y-2.5"
          >
            <PillDropdown
              label="Selecionar Lead do CRM (opcional)"
              value={leadId}
              onChange={(id) => {
                setLeadId(id);
                const found = crmLeads.find((l) => l.id === id);
                if (found) {
                  setClientName(found.clientName || found.title);
                  if (found.phone) setContactPhone(found.phone);
                  if (found.ownerName) setPreferredOwner(found.ownerName);
                }
              }}
              className="w-full justify-between"
              options={[
                { label: "Contato avulso / digitar abaixo", value: "" },
                ...crmLeads.slice(0, 40).map((l) => ({
                  label: l.clientName || l.title,
                  value: l.id,
                })),
              ]}
            />
            <input
              type="text"
              required
              placeholder="Nome do contato *"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="WhatsApp / Telefone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none"
              />
              <input
                type="text"
                placeholder="Responsável pref."
                value={preferredOwner}
                onChange={(e) => setPreferredOwner(e.target.value)}
                className="bg-white border border-[#eef0f6] rounded-xl px-3 py-2 text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <PillDropdown
                label={category}
                value={category}
                onChange={setCategory}
                className="w-full justify-between"
                options={CATEGORIES.map((c) => ({ label: c, value: c }))}
              />
              <PillDropdown
                label={desiredWindow}
                value={desiredWindow}
                onChange={setDesiredWindow}
                className="w-full justify-between"
                options={WINDOWS.map((w) => ({ label: w, value: w }))}
              />
            </div>
            <textarea
              rows={2}
              placeholder="Observações..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-white border border-[#eef0f6] rounded-xl px-3 py-1.5 text-xs outline-none resize-none"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 rounded-xl bg-[#18181b] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Salvar na Lista de Espera"}
            </button>
          </form>
        )}

        <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
          {items.length === 0 ? (
            <p className="text-xs text-[#94a3b8] text-center py-8">
              Nenhum contato aguardando encaixe no momento.
            </p>
          ) : (
            items.map((w) => (
              <div
                key={w.id}
                className="p-3.5 rounded-2xl bg-[#f8f9fc] border border-[#eef0f6] text-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-[#18181b]">{w.client_name}</p>
                    <p className="text-[11px] text-[#64748b]">
                      {w.category} · Turno: {w.desired_window}
                      {w.preferred_owner_name ? ` · Resp: ${w.preferred_owner_name}` : ""}
                    </p>
                    {w.notes && (
                      <p className="text-[11px] text-[#475569] mt-1">{w.notes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismiss(w.id)}
                    title="Dispensar"
                    className="p-1.5 rounded-lg text-[#94a3b8] hover:text-red-500 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onSchedule(w)}
                  className="w-full py-1.5 rounded-xl bg-[#f1effe] hover:bg-[#e5e0fd] text-[#6c63ff] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>Encaixar na agenda</span>
                </button>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
