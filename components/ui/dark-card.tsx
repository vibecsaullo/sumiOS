"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export interface DarkCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "card" | "container" | "inner";
  hoverable?: boolean;
}

export const DarkCard = React.forwardRef<HTMLDivElement, DarkCardProps>(
  (
    { className, variant = "card", hoverable = false, children, ...props },
    ref
  ) => {
    const pathname = usePathname();
    const isHome = pathname === "/";

    const darkVariantStyles = {
      card: "rounded-card p-6 bg-card-dark border border-border-subtle",
      container: "rounded-container p-7 bg-card-dark border border-border-subtle",
      inner: "rounded-[20px] p-4 bg-sidebar border border-border-subtle",
    };

    const lightVariantStyles = {
      card: "rounded-[24px] p-6 bg-white border border-[#eef0f6] shadow-sm",
      container: "rounded-[28px] p-7 bg-white border border-[#eef0f6] shadow-sm",
      inner: "rounded-[20px] p-4 bg-[#f8f9fc] border border-[#eef0f6]",
    };

    const hoverStyles =
      hoverable &&
      (isHome
        ? "transition-all duration-200 hover:border-white/20 hover:bg-card-hover cursor-pointer"
        : "transition-all duration-200 hover:border-[#d8dce8] hover:shadow-md cursor-pointer");

    return (
      <div
        ref={ref}
        className={cn(
          "relative overflow-hidden",
          isHome ? "text-white" : "text-[#18181b]",
          isHome ? darkVariantStyles[variant] : lightVariantStyles[variant],
          hoverStyles,
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

DarkCard.displayName = "DarkCard";
