"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";

export interface SelectPillOption {
  value: string;
  label: string;
}

interface SelectPillProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectPillOption[];
  placeholder?: string;
  className?: string;
  compact?: boolean;
}

export const SelectPill: React.FC<SelectPillProps> = ({
  value,
  onChange,
  options,
  placeholder = "Selecionar",
  className = "",
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 160,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setCoords({
      top: rect.bottom + 6,
      left: rect.left,
      width: Math.max(rect.width, 160),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleReposition = () => updatePosition();
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
    };
  }, [isOpen, updatePosition]);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-[#f8f9fc] hover:bg-white border rounded-full transition-all cursor-pointer ${
          compact ? "px-3 py-1.5 text-xs font-semibold" : "px-4 py-2.5 text-xs sm:text-sm font-medium"
        } ${
          isOpen
            ? "border-[#6c63ff] bg-white ring-2 ring-[#6c63ff]/15"
            : "border-[#eef0f6]"
        }`}
      >
        <span className={`truncate ${selected ? "text-[#18181b]" : "text-[#94a3b8]"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#64748b] shrink-0 transition-transform duration-150 ${
            isOpen ? "rotate-180 text-[#6c63ff]" : ""
          }`}
        />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: coords.top, left: coords.left, minWidth: coords.width }}
            className="fixed bg-white border border-[#eef0f6] rounded-2xl shadow-2xl p-1.5 z-[9999] space-y-0.5 animate-scale-in"
          >
            {options.map((opt) => {
              const isSel = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left ${
                    isSel
                      ? "bg-[#6c63ff] text-white"
                      : "text-[#18181b] hover:bg-[#f1effe] hover:text-[#6c63ff]"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
