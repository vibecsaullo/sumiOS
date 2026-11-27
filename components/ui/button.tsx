"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "primary"
    | "secondary"
    | "subtle"
    | "dashed"
    | "magic"
    | "ghost"
    | "mint"
    | "lavender";
  size?: "sm" | "md" | "lg";
  icon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      icon,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const pathname = usePathname();
    const isHome = pathname === "/";

    const baseStyles =
      "inline-flex items-center justify-center font-semibold rounded-full transition-all duration-200 select-none cursor-pointer disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]";

    const sizeStyles = {
      sm: "text-xs px-3.5 py-1.5 gap-1.5",
      md: "text-[13.5px] px-5 py-2.5 gap-2",
      lg: "text-[15px] px-6 py-3 gap-2.5",
    };

    const darkVariantStyles = {
      primary:
        "bg-white text-[#131316] hover:bg-neutral-100 shadow-sm hover:shadow-md",
      secondary:
        "bg-[#18191e] text-white border border-white/[0.08] hover:bg-[#22232a] hover:border-white/20",
      subtle:
        "bg-white/[0.06] text-[#a1a1aa] hover:text-white hover:bg-white/10",
      dashed:
        "border border-dashed border-white/20 bg-transparent text-[#a1a1aa] hover:text-white hover:border-white/40 hover:bg-white/[0.03]",
      magic:
        "bg-magic-gradient text-white shadow-glow hover:opacity-95 font-bold",
      ghost:
        "bg-transparent text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]",
      mint: "bg-pastel-mint text-pastel-mint-text hover:brightness-95",
      lavender:
        "bg-pastel-lavender text-pastel-lavender-text hover:brightness-95",
    };

    const lightVariantStyles = {
      primary:
        "bg-[#6c63ff] text-white hover:bg-[#5a52e0] shadow-sm shadow-[#6c63ff]/20 hover:shadow-md [&_svg]:!text-white",
      secondary:
        "bg-white text-[#18181b] border border-[#eef0f6] hover:bg-[#f4f5f9] hover:border-[#d8dce8] shadow-2xs [&_svg]:!text-[#475569]",
      subtle:
        "bg-[#f4f5f9] text-[#475569] hover:text-[#18181b] hover:bg-[#e2e8f0]",
      dashed:
        "border border-dashed border-[#cbd5e1] bg-transparent text-[#64748b] hover:text-[#6c63ff] hover:border-[#6c63ff] hover:bg-[#f1effe]/40",
      magic:
        "bg-magic-gradient text-white shadow-glow hover:opacity-95 font-bold",
      ghost:
        "bg-transparent text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]",
      mint: "bg-[#d8f3e5] text-[#14532d] hover:brightness-95",
      lavender: "bg-[#ece8fd] text-[#1e1b4b] hover:brightness-95",
    };

    const variantStyles = isHome ? darkVariantStyles : lightVariantStyles;

    return (
      <button
        ref={ref}
        disabled={disabled}
        className={cn(
          baseStyles,
          sizeStyles[size],
          variantStyles[variant],
          className
        )}
        {...props}
      >
        {icon && <span className="shrink-0">{icon}</span>}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
