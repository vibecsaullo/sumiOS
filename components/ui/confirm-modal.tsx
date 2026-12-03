"use client";

import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";

export interface ConfirmModalProps {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title = "Tem certeza?",
  message,
  confirmLabel = "Sim",
  cancelLabel = "Não",
  tone = "danger",
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-white border border-[#eef0f6] rounded-[28px] p-6 shadow-2xl relative text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          className="absolute top-4 right-4 w-8 h-8 rounded-full hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Fechar"
        >
          <X className="w-4 h-4" />
        </button>

        <div
          className={`w-12 h-12 rounded-2xl mx-auto mb-4 flex items-center justify-center ${
            tone === "danger"
              ? "bg-[#ffdcd5] text-[#991b1b]"
              : "bg-[#ece8fd] text-[#6c63ff]"
          }`}
        >
          <AlertTriangle className="w-6 h-6" strokeWidth={2} />
        </div>

        <h3 className="text-lg font-extrabold text-[#18181b] tracking-tight">
          {title}
        </h3>
        <p className="text-xs sm:text-sm text-[#64748b] mt-1.5 leading-relaxed">
          {message}
        </p>

        <div className="flex items-center gap-2.5 mt-6">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 px-4 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#18181b] font-bold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onCancel();
            }}
            className={`flex-1 py-2.5 px-4 rounded-full font-bold text-xs sm:text-sm text-white transition-all active:scale-98 shadow-md cursor-pointer ${
              tone === "danger"
                ? "bg-[#ef4444] hover:bg-[#dc2626] shadow-red-500/20"
                : "bg-[#6c63ff] hover:bg-[#5a52e0] shadow-[#6c63ff]/25"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
