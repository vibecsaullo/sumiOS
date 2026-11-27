"use client";

import React, { useState, useEffect } from "react";
import { X, Trash2 } from "lucide-react";
import { Invoice } from "./types";
import { Button } from "@/components/ui/button";

interface InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (invoice: Omit<Invoice, "id"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  invoiceToEdit?: Invoice | null;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  invoiceToEdit,
}) => {
  const [clientName, setClientName] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState<"pending" | "received" | "overdue">("pending");

  useEffect(() => {
    if (invoiceToEdit) {
      setClientName(invoiceToEdit.clientName);
      setDescription(invoiceToEdit.description);
      setAmount(invoiceToEdit.amount.toString());
      setDueDate(invoiceToEdit.dueDate);
      setStatus(invoiceToEdit.status);
    } else {
      setClientName("");
      setDescription("");
      setAmount("");
      const d = new Date();
      d.setDate(d.getDate() + 7);
      setDueDate(d.toISOString().split("T")[0]);
      setStatus("pending");
    }
  }, [invoiceToEdit, isOpen]);

  if (!isOpen) return null;

  const formatCurrency = (val: string) => {
    const clean = val.replace(/\D/g, "");
    if (!clean) return "";
    const num = parseInt(clean, 10);
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(num);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !description.trim()) return;

    const parsedAmount = parseInt(amount.replace(/\D/g, ""), 10) || 0;

    onSave({
      id: invoiceToEdit?.id,
      clientName: clientName.trim(),
      description: description.trim(),
      amount: parsedAmount,
      dueDate: dueDate || new Date().toISOString().split("T")[0],
      status,
      receivedAt: status === "received" ? new Date().toISOString() : undefined,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-[calc(100vw-24px)] max-w-lg max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div>
            <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
              {invoiceToEdit ? "Editar parcela / fatura" : "Nova parcela a receber"}
            </h3>
            <p className="text-xs text-[#64748b] mt-0.5">
              Cadastre recebimentos futuros ou confirme faturamentos do estúdio.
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
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Cliente / Empresa *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Studio Lumina, Nexura Tech"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Descrição do Serviço *
            </label>
            <input
              type="text"
              required
              placeholder="ex: Sinal 50% - Design de App, Parcela Final"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Valor (R$) *
              </label>
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#64748b]">
                  R$
                </span>
                <input
                  type="text"
                  required
                  placeholder="3.500"
                  value={amount ? formatCurrency(amount).replace("R$", "").trim() : ""}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-12 pr-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all font-bold font-display"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Data de Vencimento *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              Status da Cobrança
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStatus("pending")}
                className={`py-2 px-3 rounded-full text-xs font-bold border transition-all text-center cursor-pointer ${
                  status === "pending"
                    ? "bg-[#cff0f8] text-[#0c4a6e] border-transparent shadow-2xs"
                    : "bg-[#f8f9fc] text-[#64748b] border-[#eef0f6] hover:text-[#18181b]"
                }`}
              >
                Pendente
              </button>
              <button
                type="button"
                onClick={() => setStatus("received")}
                className={`py-2 px-3 rounded-full text-xs font-bold border transition-all text-center cursor-pointer ${
                  status === "received"
                    ? "bg-[#d8f3e5] text-[#14532d] border-transparent shadow-2xs"
                    : "bg-[#f8f9fc] text-[#64748b] border-[#eef0f6] hover:text-[#18181b]"
                }`}
              >
                Recebido
              </button>
              <button
                type="button"
                onClick={() => setStatus("overdue")}
                className={`py-2 px-3 rounded-full text-xs font-bold border transition-all text-center cursor-pointer ${
                  status === "overdue"
                    ? "bg-[#ffdcd5] text-[#7f1d1d] border-transparent shadow-2xs"
                    : "bg-[#f8f9fc] text-[#64748b] border-[#eef0f6] hover:text-[#18181b]"
                }`}
              >
                Atrasado
              </button>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-between gap-3">
            {invoiceToEdit && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  if (confirm("Deseja realmente excluir esta parcela?")) {
                    onDelete(invoiceToEdit.id);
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
                {invoiceToEdit ? "Salvar alterações" : "Adicionar parcela"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
