"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownOption {
  label: string;
  value: string;
}

export interface PillDropdownProps {
  label: string;
  options: DropdownOption[];
  value?: string;
  onChange?: (val: string) => void;
  icon?: React.ReactNode;
  className?: string;
}

export const PillDropdown: React.FC<PillDropdownProps> = ({
  label,
  options,
  value,
  onChange,
  icon,
  className,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption ? selectedOption.label : label;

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
    <div className="relative inline-block" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex items-center gap-2 px-4 py-2 rounded-full bg-[#18191e] border border-white/[0.08] hover:border-white/20 text-[13px] text-white font-medium transition-all duration-200 select-none",
          isOpen && "border-white/30 bg-[#22232a]",
          className
        )}
      >
        {icon && <span className="text-[#a1a1aa]">{icon}</span>}
        <span>{displayLabel}</span>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-[#71717a] transition-transform duration-200",
            isOpen && "rotate-180"
          )}
          strokeWidth={1.8}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 min-w-[180px] bg-[#18191e] border border-white/[0.12] rounded-[20px] p-1.5 shadow-2xl z-50 animate-scale-in">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange?.(opt.value);
                setIsOpen(false);
              }}
              className={cn(
                "w-full text-left px-3.5 py-2 rounded-full text-[13px] transition-colors flex items-center justify-between",
                opt.value === value
                  ? "bg-white/10 text-white font-semibold"
                  : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.06]"
              )}
            >
              <span>{opt.label}</span>
              {opt.value === value && (
                <span className="w-1.5 h-1.5 rounded-full bg-pastel-mint-accent" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
