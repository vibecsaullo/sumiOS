import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?:
    | "default"
    | "subtle"
    | "mint"
    | "ice"
    | "lavender"
    | "coral"
    | "amber"
    | "purple";
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant = "default",
  dot = false,
  children,
  ...props
}) => {
  const baseStyles =
    "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold tracking-wide uppercase select-none";

  const variantStyles = {
    default: "bg-white/10 text-white border border-white/10",
    subtle: "bg-white/[0.06] text-[#a1a1aa] border border-white/[0.05]",
    mint: "bg-pastel-mint text-pastel-mint-text",
    ice: "bg-pastel-ice text-pastel-ice-text",
    lavender: "bg-pastel-lavender text-pastel-lavender-text",
    coral: "bg-pastel-coral text-pastel-coral-text",
    amber: "bg-pastel-amber text-pastel-amber-text",
    purple: "bg-[#7c5cfc]/20 text-[#ece8fd] border border-[#7c5cfc]/30",
  };

  const dotStyles = {
    default: "bg-white",
    subtle: "bg-[#a1a1aa]",
    mint: "bg-[#16a34a]",
    ice: "bg-[#0284c7]",
    lavender: "bg-[#7c5cfc]",
    coral: "bg-[#e11d48]",
    amber: "bg-[#d97706]",
    purple: "bg-[#7c5cfc]",
  };

  return (
    <span className={cn(baseStyles, variantStyles[variant], className)} {...props}>
      {dot && (
        <span
          className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotStyles[variant])}
        />
      )}
      {children}
    </span>
  );
};
