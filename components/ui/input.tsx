"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  isSearch?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, icon, isSearch, type = "text", ...props }, ref) => {
    const pathname = usePathname();
    const isHome = pathname === "/";

    return (
      <div className="relative flex items-center">
        {isSearch && !icon && (
          <Search
            className={cn(
              "absolute left-4 w-4 h-4 pointer-events-none",
              isHome ? "text-[#71717a]" : "text-[#8b89a6]"
            )}
            strokeWidth={1.8}
          />
        )}
        {icon && (
          <span
            className={cn(
              "absolute left-4 pointer-events-none",
              isHome ? "text-[#71717a]" : "text-[#8b89a6]"
            )}
          >
            {icon}
          </span>
        )}
        <input
          type={type}
          ref={ref}
          className={cn(
            "w-full rounded-full text-[13.5px] py-2.5 transition-all duration-200 outline-none",
            isHome
              ? "bg-[#18191e] border border-white/[0.08] text-white placeholder-[#71717a] focus:border-white/25 focus:ring-1 focus:ring-white/10"
              : "bg-[#f1effe] border border-[#e5e0fe] text-[#18181b] placeholder-[#8b89a6] focus:bg-white focus:border-[#6c63ff] focus:ring-2 focus:ring-[#6c63ff]/15",
            isSearch || icon ? "pl-11 pr-4" : "px-5",
            className
          )}
          {...props}
        />
      </div>
    );
  }
);

Input.displayName = "Input";
