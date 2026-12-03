"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface GoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentGoal: number | null;
  currentMonthName: string;
  onSaveGoal: (goal: number | null) => void;
}

const PRESETS = [5000, 8000, 10000, 15000, 20000];

export const GoalModal: React.FC<GoalModalProps> = ({
  isOpen,
  onClose,
  currentGoal,
  currentMonthName,
  onSaveGoal,
}) => {
  const [goalInput, setGoalInput] = useState("");

  useEffect(() => {
    if (currentGoal && currentGoal > 0) {
      setGoalInput(currentGoal.toString());
    } else {
      setGoalInput("");
    }
  }, [currentGoal, isOpen]);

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

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    setGoalInput(raw);
  };

  const handlePresetClick = (amount: number) => {
    setGoalInput(amount.toString());
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(goalInput.replace(/\D/g, ""), 10);
    if (!isNaN(parsed) && parsed > 0) {
      onSaveGoal(parsed);
    } else {
      onSaveGoal(null);
    }
    onClose();
  };

  const handleRemove = () => {
    onSaveGoal(null);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 overflow-y-auto select-none animate-fade-in">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative my-auto w-full max-w-md max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-5 sm:p-8 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-[#eef0f6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center shadow-2xs">
              <Target className="w-5 h-5" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#18181b] tracking-tight">
                Meta de {currentMonthName}
              </h3>
              <p className="text-xs text-[#64748b] mt-0.5">
                Defina um objetivo para acompanhar o que entra.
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
        <form onSubmit={handleSubmit} className="space-y-5 pt-4">
          <div>
            <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-2">
              Valor da Meta Mensal (R$)
            </label>
            <div className="relative">
              <span className="absolute left-5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#64748b]">
                R$
              </span>
              <input
                type="text"
                autoFocus
                placeholder="10.000"
                value={
                  goalInput
                    ? formatCurrency(goalInput).replace("R$", "").trim()
                    : ""
                }
                onChange={handleInputChange}
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-12 pr-5 py-3 text-base text-[#18181b] placeholder-[#94a3b8] outline-none transition-all font-display font-extrabold"
              />
            </div>
          </div>

          {/* Quick presets */}
          <div>
            <span className="block text-[11px] font-bold text-[#94a3b8] uppercase tracking-wider mb-2">
              Sugestões rápidas
            </span>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((amt) => {
                const isSelected = parseInt(goalInput, 10) === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handlePresetClick(amt)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#6c63ff] text-white border-[#6c63ff] shadow-sm"
                        : "bg-[#f8f9fc] text-[#475569] border-[#eef0f6] hover:text-[#18181b] hover:border-[#d8dce8]"
                    }`}
                  >
                    {new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                      maximumFractionDigits: 0,
                    }).format(amt)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="pt-4 border-t border-[#eef0f6] flex items-center justify-between gap-3">
            {currentGoal ? (
              <button
                type="button"
                onClick={handleRemove}
                className="text-xs font-semibold text-red-600 hover:underline flex items-center gap-1.5 px-3 py-2 rounded-full hover:bg-red-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remover meta</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} type="button">
                Cancelar
              </Button>
              <Button variant="primary" size="sm" type="submit">
                Salvar meta
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
