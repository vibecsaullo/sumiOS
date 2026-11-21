import React from "react";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  isSearch?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, icon, isSearch, type = "text", ...props }, ref) => {
    return (
      <div className="relative flex items-center">
        {isSearch && !icon && (
          <Search
            className="absolute left-4 w-4 h-4 text-[#71717a] pointer-events-none"
            strokeWidth={1.8}
          />
        )}
        {icon && (
          <span className="absolute left-4 text-[#71717a] pointer-events-none">
            {icon}
          </span>
        )}
        <input
          type={type}
          ref={ref}
          className={cn(
            "w-full bg-[#18191e] border border-white/[0.08] rounded-full text-[13.5px] text-white placeholder-[#71717a] py-2.5 transition-all duration-200 outline-none focus:border-white/25 focus:ring-1 focus:ring-white/10",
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
