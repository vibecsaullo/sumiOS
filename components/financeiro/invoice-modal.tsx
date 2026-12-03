"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Trash2, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import {
  Invoice,
  InvoiceKind,
  INCOME_CATEGORIES,
  EXPENSE_CATEGORIES,
} from "./types";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { SelectPill } from "@/components/ui/select-pill";

interface InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (invoice: Omit<Invoice, "id"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  invoiceToEdit?: Invoice | null;
  knownClients?: string[];
}

function sanitizeCurrencyInput(raw: string): string {
  const cleaned = raw.replace(/[^\d,]/g, "");
  const idx = cleaned.indexOf(",");
  if (idx === -1) return cleaned;
  return `${cleaned.slice(0, idx)},${cleaned.slice(idx + 1).replace(/,/g, "").slice(0, 2)}`;
}

function formatCurrencyInput(val: string): string {
  if (!val) return "";
  const [intPart, decPart] = val.split(",");
  const formattedInt = intPart ? Number(intPart).toLocaleString("pt-BR") : "0";
  return decPart !== undefined ? `R$ ${formattedInt},${decPart}` : `R$ ${formattedInt}`;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  invoiceToEdit,
  knownClients = [],
}) => {
  const [kind, setKind] = useState<InvoiceKind>("income");
  const [clientName, setClientName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(INCOME_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState<"pending" | "received" | "overdue">("pending");

  useEffect(() => {
    if (!isOpen) return;
    if (invoiceToEdit) {
      const k = invoiceToEdit.kind || "income";
      setKind(k);
      setClientName(invoiceToEdit.clientName);
      setDescription(invoiceToEdit.description);
      setCategory(
        invoiceToEdit.category ||
          (k === "expense" ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0])
      );
      const hasCents = Math.round(Math.abs((invoiceToEdit.amount || 0) % 1) * 100) !== 0;
      setAmount(
        invoiceToEdit.amount
          ? hasCents
            ? invoiceToEdit.amount.toFixed(2).replace(".", ",")
            : String(Math.round(invoiceToEdit.amount))
          : ""
      );
      setDueDate(invoiceToEdit.dueDate);
      setStatus(invoiceToEdit.status);
    } else {
      setKind("income");
      setClientName("");
      setDescription("");
      setCategory(INCOME_CATEGORIES[0]);
      setAmount("");
      const d = new Date();
      d.setDate(d.getDate() + 7);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      setDueDate(`${y}-${m}-${day}`);
      setStatus("pending");
    }
  }, [invoiceToEdit, isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  const categories = kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const handleKindChange = (nextKind: InvoiceKind) => {
    setKind(nextKind);
    setCategory(nextKind === "expense" ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Math.max(0, Number(amount.replace(",", ".")) || 0);
    if (!clientName.trim() || parsedAmount <= 0 || !dueDate) return;

    onSave({
      id: invoiceToEdit?.id,
      kind,
      clientName: clientName.trim(),
      description: description.trim() || (kind === "expense" ? "Despesa do estúdio" : "Serviço prestado"),
      category,
      amount: parsedAmount,
      dueDate,
      status,
      receivedAt:
        status === "received"
          ? invoiceToEdit?.receivedAt || new Date().toISOString()
          : undefined,
    });
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 overflow-y-auto select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative my-auto w-full max-w-lg max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
              {invoiceToEdit ? "Editar Lançamento" : "Novo Lançamento"}
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Registre entradas de clientes ou despesas do estúdio.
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

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-5">
          {/* Tipo: Entrada vs Saída */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[#f4f5f9]">
            <button
              type="button"
              onClick={() => handleKindChange("income")}
              className={`py-2 px-4 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                kind === "income"
                  ? "bg-[#d8f3e5] text-[#14532d] shadow-xs"
                  : "text-[#64748b] hover:text-[#18181b]"
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Entrada (Receita)</span>
            </button>
            <button
              type="button"
              onClick={() => handleKindChange("expense")}
              className={`py-2 px-4 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                kind === "expense"
                  ? "bg-[#ffdcd5] text-[#7f1d1d] shadow-xs"
                  : "text-[#64748b] hover:text-[#18181b]"
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Saída (Despesa)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                {kind === "expense" ? "Fornecedor / Título *" : "Cliente *"}
              </label>
              <input
                type="text"
                required
                list={kind === "income" ? "finance-known-clients" : undefined}
                placeholder={kind === "expense" ? "ex: Figma / Adobe / Imposto" : "ex: Studio Nova"}
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
              {knownClients.length > 0 && kind === "income" && (
                <datalist id="finance-known-clients">
                  {knownClients.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Categoria
              </label>
              <SelectPill
                value={category}
                onChange={setCategory}
                options={categories.map((c) => ({ value: c, label: c }))}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Descrição
            </label>
            <input
              type="text"
              placeholder={
                kind === "expense"
                  ? "ex: Assinatura mensal de ferramenta"
                  : "ex: Parcela 1/2 — Design System"
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Valor (R$) *
              </label>
              <input
                type="text"
                required
                inputMode="decimal"
                placeholder="R$ 2.500,00"
                value={formatCurrencyInput(amount)}
                onChange={(e) => setAmount(sanitizeCurrencyInput(e.target.value))}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all font-bold font-display"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Data de Vencimento *
              </label>
              <DatePicker value={dueDate} onChange={setDueDate} />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Status
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStatus("pending")}
                className={`py-2 px-3 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                  status === "pending"
                    ? "bg-[#cff0f8] text-[#0c4a6e] border-[#0c4a6e]/20 shadow-xs"
                    : "bg-[#f8f9fc] text-[#64748b] border-[#eef0f6] hover:text-[#18181b]"
                }`}
              >
                {kind === "expense" ? "A Pagar" : "A Receber"}
              </button>

              <button
                type="button"
                onClick={() => setStatus("received")}
                className={`py-2 px-3 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                  status === "received"
                    ? "bg-[#d8f3e5] text-[#14532d] border-[#14532d]/20 shadow-xs"
                    : "bg-[#f8f9fc] text-[#64748b] border-[#eef0f6] hover:text-[#18181b]"
                }`}
              >
                {kind === "expense" ? "Pago" : "Recebido"}
              </button>

              <button
                type="button"
                onClick={() => setStatus("overdue")}
                className={`py-2 px-3 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                  status === "overdue"
                    ? "bg-[#ffdcd5] text-[#7f1d1d] border-[#7f1d1d]/20 shadow-xs"
                    : "bg-[#f8f9fc] text-[#64748b] border-[#eef0f6] hover:text-[#18181b]"
                }`}
              >
                Atrasado
              </button>
            </div>
          </div>

          <div className="pt-4 flex items-center justify-between gap-3 border-t border-[#eef0f6]">
            {invoiceToEdit && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(invoiceToEdit.id);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {invoiceToEdit ? "Salvar Alterações" : "Adicionar"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
