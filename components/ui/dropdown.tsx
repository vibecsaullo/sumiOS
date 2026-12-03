"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownOption {
  label: string;
  value: string;
  subtitle?: string;
  avatarUrl?: string | null;
  initials?: string;
}

export interface PendingInviteDropdownItem {
  id: string;
  label: string;
  subtitle?: string;
}

export interface PillDropdownProps {
  label: string;
  options: DropdownOption[];
  value?: string;
  onChange?: (val: string) => void;
  icon?: React.ReactNode;
  className?: string;
  align?: "left" | "right";
  pendingItems?: PendingInviteDropdownItem[];
  footerAction?: {
    label: string;
    onClick: () => void;
  };
}

export const PillDropdown: React.FC<PillDropdownProps> = ({
  label,
  options,
  value,
  onChange,
  icon,
  className,
  align = "left",
  pendingItems,
  footerAction,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<"left" | "right">(align);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption ? selectedOption.label : label;

  useEffect(() => {
    setResolvedAlign(align);
  }, [align]);

  useEffect(() => {
    if (!isOpen || !dropdownRef.current || typeof window === "undefined") return;
    const rect = dropdownRef.current.getBoundingClientRect();
    const estimatedMenuWidth = 240;
    if (align === "left" && rect.left + estimatedMenuWidth > window.innerWidth - 12) {
      setResolvedAlign("right");
    } else if (align === "right" && rect.right - estimatedMenuWidth < 12) {
      setResolvedAlign("left");
    } else {
      setResolvedAlign(align);
    }
  }, [isOpen, align]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div
      className={cn(
        "relative",
        className?.includes("w-full") ? "block w-full" : "inline-block"
      )}
      ref={dropdownRef}
    >
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex items-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold transition-all duration-200 select-none cursor-pointer bg-white border border-[#eef0f6] hover:border-[#d8dce8] text-[#18181b] shadow-2xs",
          isOpen && "border-[#6c63ff] bg-[#f1effe] text-[#6c63ff]",
          className
        )}
      >
        {icon && <span className="text-[#64748b]">{icon}</span>}
        <span>{displayLabel}</span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-[#64748b] transition-transform duration-200",
            isOpen && "rotate-180"
          )}
          strokeWidth={1.8}
        />
      </button>

      {isOpen && (
        <div
          className={cn(
            "absolute mt-2 min-w-[210px] w-max max-w-[calc(100vw-24px)] max-h-72 overflow-y-auto rounded-[20px] p-1.5 shadow-2xl z-[120] animate-scale-in bg-white border border-[#eef0f6]",
            resolvedAlign === "right" ? "right-0" : "left-0"
          )}
        >
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange?.(opt.value);
                setIsOpen(false);
              }}
              className={cn(
                "w-full text-left px-3 py-2 rounded-2xl text-[13px] transition-colors flex items-center justify-between gap-2 cursor-pointer",
                opt.value === value
                  ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                  : "text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                {(opt.avatarUrl || opt.initials) && (
                  <span className="w-6 h-6 rounded-full bg-[#f1effe] text-[#6c63ff] text-[10px] font-extrabold flex items-center justify-center overflow-hidden shrink-0">
                    {opt.avatarUrl ? (
                      <img src={opt.avatarUrl} alt={opt.label} className="w-full h-full object-cover" />
                    ) : (
                      opt.initials
                    )}
                  </span>
                )}
                <span className="min-w-0 flex flex-col">
                  <span className="truncate">{opt.label}</span>
                  {opt.subtitle && (
                    <span className="text-[10px] font-medium text-[#94a3b8] truncate">
                      {opt.subtitle}
                    </span>
                  )}
                </span>
              </span>
              {opt.value === value && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#6c63ff] shrink-0" />
              )}
            </button>
          ))}
          {pendingItems && pendingItems.length > 0 && (
            <div className="pt-1.5 mt-1 border-t border-[#eef0f6] space-y-1">
              <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#94a3b8] block">
                Convites pendentes
              </span>
              {pendingItems.map((inv) => (
                <div
                  key={inv.id}
                  className="px-3 py-1.5 rounded-2xl bg-[#f8f9fc] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#18181b] truncate">
                      {inv.label}
                    </p>
                    {inv.subtitle && (
                      <p className="text-[10px] text-[#64748b] truncate">{inv.subtitle}</p>
                    )}
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9.5px] font-bold shrink-0">
                    Aguardando
                  </span>
                </div>
              ))}
            </div>
          )}
          {footerAction && (
            <div className="pt-1.5 mt-1 border-t border-[#eef0f6]">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  footerAction.onClick();
                }}
                className="w-full text-left px-3 py-1.5 rounded-full text-xs font-bold text-[#6c63ff] hover:bg-[#f1effe] transition-colors cursor-pointer"
              >
                {footerAction.label}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
