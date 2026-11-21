import React from "react";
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
    const variantStyles = {
      card: "rounded-card p-6 bg-card-dark border border-border-subtle",
      container: "rounded-container p-7 bg-card-dark border border-border-subtle",
      inner: "rounded-[20px] p-4 bg-sidebar border border-border-subtle",
    };

    const hoverStyles =
      hoverable &&
      "transition-all duration-200 hover:border-white/20 hover:bg-card-hover cursor-pointer";

    return (
      <div
        ref={ref}
        className={cn(
          "relative overflow-hidden text-white",
          variantStyles[variant],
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
