"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, Check, FolderKanban, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { SelectPill } from "@/components/ui/select-pill";
import { ClientItem } from "@/components/clientes/types";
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
  knownClients?: ClientItem[];
}

function sanitizeCurrencyInput(raw: string): string {
  const cleaned = raw.replace(/[^\d,]/g, "");
  const commaIdx = cleaned.indexOf(",");
  if (commaIdx === -1) return cleaned;
  const intPart = cleaned.slice(0, commaIdx);
  const decPart = cleaned.slice(commaIdx + 1).replace(/,/g, "").slice(0, 2);
  return `${intPart},${decPart}`;
}

function formatCurrencyInput(val: string): string {
  if (!val) return "";
  const [intPart, decPart] = val.split(",");
  const formattedInt = intPart ? Number(intPart).toLocaleString("pt-BR") : "0";
  return decPart !== undefined ? `R$ ${formattedInt},${decPart}` : `R$ ${formattedInt}`;
}

function parseCurrencyInput(val: string): number {
  if (!val) return 0;
  const normalized = val.includes(",")
    ? val.replace(/\./g, "").replace(",", ".")
    : val;
  return Math.max(0, Number(normalized) || 0);
}

function numberToCurrencyInput(num: number | string | null | undefined): string {
  const n = typeof num === "string" ? parseCurrencyInput(num) : Number(num);
  if (!n || isNaN(n) || n <= 0) return "";
  const hasCents = Math.round(Math.abs(n % 1) * 100) !== 0;
  return hasCents ? n.toFixed(2).replace(".", ",") : String(Math.round(n));
}

function resolveModalProjectAmount(project: any): number {
  if (!project || typeof project !== "object") return 0;
  const direct = Number(project.amount);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const value = Number(project.value);
  if (Number.isFinite(value) && value > 0) return value;
  const cents =
    Number(project.total_cents) ||
    Number(project.contract_value_cents) ||
    Number(project.contractValueCents) ||
    Number(project.amount_cents);
  if (Number.isFinite(cents) && cents > 0) return Number((cents / 100).toFixed(2));
  return Number.isFinite(direct) ? Math.max(0, direct) : 0;
}

function resolveModalPaidAmount(project: any): number {
  if (!project || typeof project !== "object") return 0;
  const direct = Number(project.paidAmount ?? project.paid_amount);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const cents = Number(project.paid_cents);
  if (Number.isFinite(cents) && cents > 0) return Number((cents / 100).toFixed(2));
  return 0;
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
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
  const [clientDropdownCoords, setClientDropdownCoords] = useState({ top: 0, left: 0, width: 240 });
  const clientFieldRef = useRef<HTMLDivElement>(null);
  const clientPopoverRef = useRef<HTMLDivElement>(null);

  const updateClientDropdownPos = useCallback(() => {
    if (!clientFieldRef.current) return;
    const rect = clientFieldRef.current.getBoundingClientRect();
    setClientDropdownCoords({
      top: rect.bottom + 6,
      left: rect.left,
      width: Math.max(rect.width, 240),
    });
  }, []);

  useEffect(() => {
    if (!clientDropdownOpen) return;
    updateClientDropdownPos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        clientFieldRef.current &&
        !clientFieldRef.current.contains(target) &&
        (!clientPopoverRef.current || !clientPopoverRef.current.contains(target))
      ) {
        setClientDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", updateClientDropdownPos, true);
    window.addEventListener("resize", updateClientDropdownPos);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", updateClientDropdownPos, true);
      window.removeEventListener("resize", updateClientDropdownPos);
    };
  }, [clientDropdownOpen, updateClientDropdownPos]);

  useEffect(() => {
    if (!isOpen) return;
    if (projectToEdit) {
      setTitle(projectToEdit.title);
      setClientName(projectToEdit.clientName);
      setColumnId(projectToEdit.columnId);
      setProjectType(projectToEdit.projectType);
      setAmount(numberToCurrencyInput(resolveModalProjectAmount(projectToEdit)));
      setPaymentStatus(projectToEdit.paymentStatus || "pendente");
      setPaidAmount(numberToCurrencyInput(resolveModalPaidAmount(projectToEdit)));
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

    const numericAmount = parseCurrencyInput(amount);
    let numericPaid = parseCurrencyInput(paidAmount);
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
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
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
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                  Cliente
                </label>
                {knownClients.some(
                  (c) => c.name.trim().toLowerCase() === clientName.trim().toLowerCase()
                ) && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#d8f3e5] text-[#14532d]">
                    Vinculado a Clientes ✓
                  </span>
                )}
              </div>

              <div ref={clientFieldRef} className="relative">
                <input
                  type="text"
                  value={clientName}
                  onFocus={() => setClientDropdownOpen(true)}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    setClientDropdownOpen(true);
                  }}
                  placeholder="Selecione ou digite o cliente..."
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-5 pr-10 py-2.5 text-sm text-[#18181b] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setClientDropdownOpen((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748b] hover:text-[#6c63ff] p-1 cursor-pointer"
                  tabIndex={-1}
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      clientDropdownOpen ? "rotate-180 text-[#6c63ff]" : ""
                    }`}
                  />
                </button>
              </div>

              {clientDropdownOpen &&
                typeof document !== "undefined" &&
                createPortal(
                  <div
                    ref={clientPopoverRef}
                    style={{
                      top: clientDropdownCoords.top,
                      left: clientDropdownCoords.left,
                      width: clientDropdownCoords.width,
                    }}
                    className="fixed bg-white border border-[#eef0f6] rounded-2xl shadow-2xl p-1.5 z-[9999] max-h-60 overflow-y-auto space-y-0.5 animate-scale-in"
                  >
                    {(() => {
                      const q = clientName.trim().toLowerCase();
                      const filtered = knownClients.filter(
                        (c) =>
                          !q ||
                          c.name.toLowerCase().includes(q) ||
                          c.contact.toLowerCase().includes(q) ||
                          c.segment.toLowerCase().includes(q)
                      );
                      if (filtered.length === 0) {
                        return (
                          <p className="px-3 py-2 text-xs text-[#64748b]">
                            {knownClients.length === 0
                              ? "Nenhum cliente cadastrado ainda."
                              : "Nenhum cliente encontrado — será criado com este nome."}
                          </p>
                        );
                      }
                      return filtered.map((c) => {
                        const isSel = c.name.trim().toLowerCase() === q;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setClientName(c.name);
                              const seg = (c.segment || "").toLowerCase();
                              if (seg.includes("saas") || seg.includes("tecnologia")) {
                                setProjectType("dev");
                              } else if (seg.includes("agência") || seg.includes("estúdio")) {
                                setProjectType("design");
                              }
                              if (!notes.trim()) {
                                const autoNotes = [
                                  c.contact && c.contact !== c.name ? `Contato: ${c.contact}` : "",
                                  c.phone ? `Telefone: ${c.phone}` : "",
                                  c.email ? `E-mail: ${c.email}` : "",
                                  c.notes ? c.notes : "",
                                ]
                                  .filter(Boolean)
                                  .join("\n");
                                if (autoNotes) setNotes(autoNotes);
                              }
                              setClientDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                              isSel
                                ? "bg-[#6c63ff] text-white"
                                : "text-[#18181b] hover:bg-[#f1effe]"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{c.name}</p>
                              <p
                                className={`text-[10.5px] truncate ${
                                  isSel ? "text-white/80" : "text-[#64748b]"
                                }`}
                              >
                                {c.contact} · {c.segment}
                              </p>
                            </div>
                            {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      });
                    })()}
                  </div>,
                  document.body
                )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Etapa
              </label>
              <SelectPill
                value={columnId}
                onChange={(val) => setColumnId(val as StudioColumnId)}
                options={STUDIO_COLUMNS.map((col) => ({ value: col.id, label: col.title }))}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Tipo
              </label>
              <SelectPill
                value={projectType}
                onChange={(val) => setProjectType(val as ProjectType)}
                options={[
                  { value: "design", label: "Design UI/UX" },
                  { value: "dev", label: "Desenvolvimento" },
                  { value: "branding", label: "Branding" },
                  { value: "other", label: "Outro" },
                ]}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Prioridade
              </label>
              <SelectPill
                value={priorityTag || ""}
                onChange={(val) => setPriorityTag(val as StudioProject["priorityTag"])}
                options={[
                  { value: "Em dia", label: "Em dia" },
                  { value: "Atenção", label: "Atenção" },
                  { value: "Urgente", label: "Urgente" },
                  { value: "", label: "Sem tag" },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Valor Total (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={formatCurrencyInput(amount)}
                onChange={(e) => setAmount(sanitizeCurrencyInput(e.target.value))}
                placeholder="R$ 4.500,00"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm font-semibold text-[#18181b] outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Pagamento
              </label>
              <SelectPill
                value={paymentStatus}
                onChange={(val) => setPaymentStatus(val as PaymentStatus)}
                options={[
                  { value: "pendente", label: "Pendente" },
                  { value: "parcelado", label: "Parcelado" },
                  { value: "pago", label: "Pago" },
                ]}
              />
            </div>

            {paymentStatus === "parcelado" ? (
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Já Recebido (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formatCurrencyInput(paidAmount)}
                  onChange={(e) => setPaidAmount(sanitizeCurrencyInput(e.target.value))}
                  placeholder="R$ 2.250,00"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm font-semibold text-[#18181b] outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Entrega
                </label>
                <DatePicker value={dueDate} onChange={setDueDate} />
              </div>
            )}
          </div>

          {paymentStatus === "parcelado" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Data de Início
                </label>
                <DatePicker value={startDate} onChange={setStartDate} />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Prazo de Entrega
                </label>
                <DatePicker value={dueDate} onChange={setDueDate} />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Data de Início
              </label>
              <DatePicker value={startDate} onChange={setStartDate} />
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
