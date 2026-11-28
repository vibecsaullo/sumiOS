"use client";

import React, { useState, useEffect } from "react";
import { X, Plus, Trash2, Check, FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  StudioProject,
  StudioColumnId,
  ProjectType,
  PaymentStatus,
  ProjectDeliverable,
  STUDIO_COLUMNS,
  getLocalDateStr,
} from "./types";

interface ProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (project: Omit<StudioProject, "id" | "createdAt" | "updatedAt">) => void;
  projectToEdit?: StudioProject | null;
  defaultColumnId?: StudioColumnId;
  knownClients?: string[];
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  onClose,
  onSave,
  projectToEdit,
  defaultColumnId = "iniciacao",
  knownClients = [],
}) => {
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [columnId, setColumnId] = useState<StudioColumnId>(defaultColumnId);
  const [projectType, setProjectType] = useState<ProjectType>("design");
  const [amount, setAmount] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("pendente");
  const [paidAmount, setPaidAmount] = useState("");
  const [startDate, setStartDate] = useState(getLocalDateStr(0));
  const [dueDate, setDueDate] = useState(getLocalDateStr(14));
  const [priorityTag, setPriorityTag] = useState<StudioProject["priorityTag"]>("Em dia");
  const [notes, setNotes] = useState("");
  const [deliverables, setDeliverables] = useState<ProjectDeliverable[]>([]);
  const [newDeliverableText, setNewDeliverableText] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    if (projectToEdit) {
      setTitle(projectToEdit.title);
      setClientName(projectToEdit.clientName);
      setColumnId(projectToEdit.columnId);
      setProjectType(projectToEdit.projectType);
      setAmount(String(projectToEdit.amount || 0));
      setPaymentStatus(projectToEdit.paymentStatus);
      setPaidAmount(String(projectToEdit.paidAmount || 0));
      setStartDate(projectToEdit.startDate || getLocalDateStr(0));
      setDueDate(projectToEdit.dueDate || getLocalDateStr(14));
      setPriorityTag(projectToEdit.priorityTag || "");
      setNotes(projectToEdit.notes || "");
      setDeliverables(projectToEdit.deliverables || []);
    } else {
      setTitle("");
      setClientName("");
      setColumnId(defaultColumnId);
      setProjectType("design");
      setAmount("");
      setPaymentStatus("pendente");
      setPaidAmount("0");
      setStartDate(getLocalDateStr(0));
      setDueDate(getLocalDateStr(14));
      setPriorityTag("Em dia");
      setNotes("");
      setDeliverables([]);
    }
    setNewDeliverableText("");
  }, [isOpen, projectToEdit, defaultColumnId]);

  if (!isOpen) return null;

  const handleAddDeliverable = () => {
    const trimmed = newDeliverableText.trim();
    if (!trimmed) return;
    setDeliverables((prev) => [
      ...prev,
      { id: `deliv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: trimmed, done: false },
    ]);
    setNewDeliverableText("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const numericAmount = Math.max(0, Number(amount.replace(/[^\d.,]/g, "").replace(",", ".")) || 0);
    let numericPaid = Math.max(0, Number(paidAmount.replace(/[^\d.,]/g, "").replace(",", ".")) || 0);
    if (paymentStatus === "pago") numericPaid = numericAmount;
    if (paymentStatus === "pendente") numericPaid = 0;
    if (numericPaid > numericAmount && numericAmount > 0) numericPaid = numericAmount;

    onSave({
      title: title.trim(),
      clientName: clientName.trim() || "Cliente",
      columnId,
      projectType,
      amount: numericAmount,
      paidAmount: numericPaid,
      paymentStatus,
      startDate,
      dueDate,
      priorityTag,
      deliverables,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-2xl max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center shadow-2xs">
              <FolderKanban className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                {projectToEdit ? "Editar Projeto" : "Novo Projeto"}
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Configure escopo, valores, prazos e checklist de entregas.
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

        <form onSubmit={handleSubmit} className="space-y-4 pt-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Nome do Projeto *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="ex: Redesign App Mobile"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Cliente
              </label>
              <input
                type="text"
                list="studio-known-clients"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="ex: Studio Nova"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
              {knownClients.length > 0 && (
                <datalist id="studio-known-clients">
                  {knownClients.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Etapa
              </label>
              <select
                value={columnId}
                onChange={(e) => setColumnId(e.target.value as StudioColumnId)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
              >
                {STUDIO_COLUMNS.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Tipo
              </label>
              <select
                value={projectType}
                onChange={(e) => setProjectType(e.target.value as ProjectType)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
              >
                <option value="design">Design UI/UX</option>
                <option value="dev">Desenvolvimento</option>
                <option value="branding">Branding</option>
                <option value="other">Outro</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Prioridade
              </label>
              <select
                value={priorityTag || ""}
                onChange={(e) => setPriorityTag(e.target.value as StudioProject["priorityTag"])}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
              >
                <option value="Em dia">Em dia</option>
                <option value="Atenção">Atenção</option>
                <option value="Urgente">Urgente</option>
                <option value="">Sem tag</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Valor Total (R$)
              </label>
              <input
                type="number"
                min="0"
                step="50"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="4500"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Pagamento
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
              >
                <option value="pendente">Pendente</option>
                <option value="parcelado">Parcelado</option>
                <option value="pago">Pago</option>
              </select>
            </div>

            {paymentStatus === "parcelado" ? (
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Já Recebido (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  placeholder="2250"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] outline-none"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:col-span-1">
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Início
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-3 py-2.5 text-xs text-[#18181b] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                    Entrega
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-3 py-2.5 text-xs text-[#18181b] outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {paymentStatus === "parcelado" && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Data de Início
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Prazo de Entrega
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
                />
              </div>
            </div>
          )}

          {/* Checklist de Entregáveis */}
          <div className="p-4 rounded-[20px] bg-[#f8f9fc] border border-[#eef0f6] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                Checklist de Entregáveis ({deliverables.filter((d) => d.done).length}/{deliverables.length})
              </span>
            </div>

            {deliverables.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {deliverables.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 bg-white border border-[#eef0f6] rounded-xl px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDeliverables((prev) =>
                          prev.map((d) => (d.id === item.id ? { ...d, done: !d.done } : d))
                        )
                      }
                      className="flex items-center gap-2.5 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                          item.done
                            ? "bg-[#16a34a] text-white"
                            : "border border-[#cbd5e1]"
                        }`}
                      >
                        {item.done && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          item.done ? "line-through text-[#94a3b8]" : "text-[#18181b]"
                        }`}
                      >
                        {item.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeliverables((prev) => prev.filter((d) => d.id !== item.id))
                      }
                      className="text-[#94a3b8] hover:text-red-500 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newDeliverableText}
                onChange={(e) => setNewDeliverableText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddDeliverable();
                  }
                }}
                placeholder="Adicionar entregável (ex: Protótipo no Figma)..."
                className="flex-1 bg-white border border-[#eef0f6] focus:border-[#6c63ff] rounded-full px-4 py-2 text-xs text-[#18181b] outline-none"
              />
              <button
                type="button"
                onClick={handleAddDeliverable}
                className="px-3.5 py-2 rounded-full bg-[#f1effe] text-[#6c63ff] hover:bg-[#e5e0fe] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Observações / Links
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Link do Figma, repositório ou notas do cliente..."
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-2.5 text-xs sm:text-sm text-[#18181b] outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" size="sm" type="submit">
              {projectToEdit ? "Salvar Alterações" : "Criar Projeto"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
