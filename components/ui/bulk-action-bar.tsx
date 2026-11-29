"use client";

import React from "react";
import { X, CheckSquare } from "lucide-react";

interface BulkActionBarProps {
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onClear: () => void;
  children: React.ReactNode;
}

export const BulkActionBar: React.FC<BulkActionBarProps> = ({
  selectedCount,
  totalCount,
  onSelectAll,
  onClear,
  children,
}) => {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[95vw] select-none animate-scale-in">
      <div className="bg-[#1e1f26] text-white border border-white/10 rounded-full px-3.5 py-2 shadow-2xl flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 shrink-0 pl-1">
          <span className="bg-[#6c63ff] text-white text-xs font-extrabold px-2.5 py-0.5 rounded-full">
            {selectedCount}
          </span>
          <span className="text-xs font-semibold text-white/90 whitespace-nowrap">
            {selectedCount === 1 ? "selecionado" : "selecionados"}
          </span>
        </div>

        {selectedCount < totalCount && (
          <button
            type="button"
            onClick={onSelectAll}
            className="text-[11px] font-semibold text-[#a5b4fc] hover:text-white px-2 py-1 rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0 flex items-center gap-1 whitespace-nowrap"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Todos ({totalCount})</span>
          </button>
        )}

        <div className="w-[1px] h-5 bg-white/15 shrink-0" />

        <div className="flex items-center gap-1.5 shrink-0">{children}</div>

        <button
          type="button"
          onClick={onClear}
          title="Limpar seleção"
          className="w-7 h-7 rounded-full hover:bg-white/10 text-[#94a3b8] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-1"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
