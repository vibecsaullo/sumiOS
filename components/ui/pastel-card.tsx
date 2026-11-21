import React from "react";
import { cn } from "@/lib/utils";

export interface PastelCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "mint" | "ice" | "lavender" | "coral" | "amber" | "white";
  label: string;
  badge?: string;
  badgeAction?: () => void;
  value: string | React.ReactNode;
  progressPercent?: number;
  footerText?: string;
  footerMeta?: string;
}

export const PastelCard: React.FC<PastelCardProps> = ({
  className,
  variant = "mint",
  label,
  badge,
  badgeAction,
  value,
  progressPercent,
  footerText,
  footerMeta,
  ...props
}) => {
  const variantStyles = {
    mint: {
      card: "bg-pastel-mint text-pastel-mint-text",
      border: "border-black/[0.06]",
      progressTrack: "bg-black/10",
      progressBar: "bg-pastel-mint-accent",
      subtle: "opacity-80",
    },
    ice: {
      card: "bg-pastel-ice text-pastel-ice-text",
      border: "border-black/[0.06]",
      progressTrack: "bg-black/10",
      progressBar: "bg-pastel-ice-accent",
      subtle: "opacity-80",
    },
    lavender: {
      card: "bg-pastel-lavender text-pastel-lavender-text",
      border: "border-black/[0.06]",
      progressTrack: "bg-black/10",
      progressBar: "bg-pastel-lavender-accent",
      subtle: "opacity-80",
    },
    coral: {
      card: "bg-pastel-coral text-pastel-coral-text",
      border: "border-black/[0.06]",
      progressTrack: "bg-black/10",
      progressBar: "bg-pastel-coral-accent",
      subtle: "opacity-80",
    },
    amber: {
      card: "bg-pastel-amber text-pastel-amber-text",
      border: "border-black/[0.06]",
      progressTrack: "bg-black/10",
      progressBar: "bg-pastel-amber-accent",
      subtle: "opacity-80",
    },
    white: {
      card: "bg-white text-[#131316]",
      border: "border-black/[0.06]",
      progressTrack: "bg-black/10",
      progressBar: "bg-[#131316]",
      subtle: "text-[#71717a]",
    },
  };

  const currentVariant = variantStyles[variant];

  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-card p-6 min-h-[170px] select-none shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md",
        currentVariant.card,
        className
      )}
      {...props}
    >
      {/* Top: Label and optional Badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-bold uppercase tracking-wider opacity-90">
          {label}
        </span>
        {badge && (
          <button
            type="button"
            onClick={badgeAction}
            className={cn(
              "text-[12px] font-semibold opacity-75 hover:opacity-100 transition-opacity",
              badgeAction ? "underline cursor-pointer" : ""
            )}
          >
            {badge}
          </button>
        )}
      </div>

      {/* Center: Impact Display Number */}
      <div className="my-auto py-3">
        <div className="font-display text-[44px] font-extrabold tracking-[-0.035em] leading-none">
          {value}
        </div>
      </div>

      {/* Progress Bar (Optional) */}
      {typeof progressPercent === "number" && (
        <div className="mb-2">
          <div
            className={cn(
              "w-full h-1.5 rounded-full overflow-hidden",
              currentVariant.progressTrack
            )}
          >
            <div
              className={cn("h-full rounded-full transition-all duration-500", currentVariant.progressBar)}
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        </div>
      )}

      {/* Base: Status or Progress */}
      {(footerText || footerMeta) && (
        <div
          className={cn(
            "pt-2.5 border-t flex items-center justify-between text-[13px]",
            currentVariant.border
          )}
        >
          <span className="font-medium opacity-85 truncate">
            {footerText}
          </span>
          {footerMeta && (
            <span className="font-bold shrink-0 ml-2">
              {footerMeta}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
