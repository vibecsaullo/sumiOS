"use client";

import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";

export interface ConfirmOptions {
  title?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((input) => {
    const normalized: ConfirmOptions =
      typeof input === "string" ? { description: input } : input;

    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setOptions(normalized);
    });
  }, []);

  const handleClose = (result: boolean) => {
    const resolver = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    resolver?.(result);
  };

  const isDanger = (options?.tone ?? "danger") === "danger";

  useEffect(() => {
    if (!options) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [options]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}

      {options && (
        <div
          className="fixed inset-0 z-[120] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in select-none"
          onClick={() => handleClose(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-white border border-[#eef0f6] rounded-[28px] p-6 shadow-2xl space-y-5 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                  isDanger
                    ? "bg-red-50 text-red-600"
                    : "bg-[#f1effe] text-[#6c63ff]"
                }`}
              >
                {isDanger ? (
                  <Trash2 className="w-5 h-5" strokeWidth={2} />
                ) : (
                  <AlertTriangle className="w-5 h-5" strokeWidth={2} />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-[#18181b] tracking-tight">
                  {options.title || "Tem certeza?"}
                </h3>
                <p className="text-xs text-[#64748b] mt-1 leading-relaxed font-medium">
                  {options.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9] transition-colors cursor-pointer"
              >
                {options.cancelLabel || "Cancelar"}
              </button>
              <button
                type="button"
                onClick={() => handleClose(true)}
                className={`px-5 py-2 rounded-full text-xs font-bold text-white transition-all active:scale-95 cursor-pointer shadow-sm ${
                  isDanger
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#6c63ff] hover:bg-[#5a52e0]"
                }`}
              >
                {options.confirmLabel || "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
