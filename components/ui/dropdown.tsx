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
  align?: "left" | "right";
}

export const PillDropdown: React.FC<PillDropdownProps> = ({
  label,
  options,
  value,
  onChange,
  icon,
  className,
  align = "left",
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
            "absolute mt-2 min-w-[200px] w-full max-h-60 overflow-y-auto rounded-[20px] p-1.5 shadow-2xl z-[120] animate-scale-in bg-white border border-[#eef0f6]",
            align === "right" ? "right-0" : "left-0"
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
                "w-full text-left px-3.5 py-2 rounded-full text-[13px] transition-colors flex items-center justify-between cursor-pointer",
                opt.value === value
                  ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                  : "text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              )}
            >
              <span>{opt.label}</span>
              {opt.value === value && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#6c63ff]" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
