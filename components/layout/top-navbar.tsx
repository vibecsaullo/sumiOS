"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Infinity as InfinityIcon,
  Plus,
  Bell,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface TopNavbarProps {
  onOpenCreate?: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({ onOpenCreate }) => {
  const pathname = usePathname();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const navItems = [
    { label: "Início", href: "/" },
    { label: "Estúdio", href: "/estudio" },
    { label: "Leads", href: "/leads" },
    { label: "Calendário", href: "/calendario" },
    { label: "Financeiro", href: "/financeiro" },
    { label: "Documentos", href: "/documentos" },
    { label: "Clientes", href: "/clientes" },
    { label: "Formulários", href: "/formularios" },
    { label: "E-mail", href: "/email" },
  ];

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    setNotifOpen(false);
  }, [pathname]);

  return (
    <header className="w-full select-none relative z-20">
      {/* Row 1: Brand, Desktop Nav Capsule & Global Actions */}
      <div className="w-full flex items-center justify-between px-4 py-3 md:px-6 lg:px-8 md:py-5 gap-3">
        {/* Left: Brand / Logo */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 group"
            title="Ir para o Início"
          >
            <div className="w-10 h-10 rounded-[14px] bg-[#18181b] text-white flex items-center justify-center transition-all duration-200 group-hover:bg-[#6c63ff] shadow-sm shrink-0">
              <InfinityIcon className="w-5 h-5 text-white" strokeWidth={2.2} />
            </div>
            <span className="font-extrabold text-base sm:text-lg tracking-tight text-[#18181b]">
              Sumi<span className="text-[#6c63ff]">OS</span>
            </span>
          </Link>
        </div>

        {/* Center (Desktop lg:): Floating Light Navigation Capsule */}
        <nav
          className="hidden lg:flex items-center gap-1 bg-white/90 backdrop-blur-md border border-[#eef0f6] rounded-full p-1.5 shadow-[0_6px_24px_rgba(24,24,27,0.05)] overflow-x-auto max-w-[calc(100vw-460px)] no-scrollbar"
          aria-label="Navegação Central"
        >
          {navItems.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(item.href);

            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "px-4 py-2 rounded-full text-[13px] whitespace-nowrap transition-all duration-200",
                  isActive
                    ? "font-semibold bg-[#18181b] text-white shadow-sm"
                    : "font-medium text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Global Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* + Criar Button */}
          <button
            type="button"
            onClick={onOpenCreate}
            className="bg-[#6c63ff] hover:bg-[#5a52e0] text-white font-semibold text-xs sm:text-[13px] px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full active:scale-95 transition-all duration-200 shadow-sm flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" strokeWidth={2.4} />
            <span>Criar</span>
          </button>

          {/* Notifications Button */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
              title="Notificações"
              className={cn(
                "w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#eef0f6] bg-white/95 backdrop-blur-md hover:bg-[#f4f5f9] flex items-center justify-center text-[#475569] hover:text-[#18181b] transition-all relative cursor-pointer shadow-[0_4px_16px_rgba(24,24,27,0.04)]",
                notifOpen && "border-[#6c63ff]/40 bg-[#f1effe] text-[#6c63ff]"
              )}
            >
              <Bell className="w-4 h-4" strokeWidth={1.8} />
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#ff6b3d] ring-2 ring-white" />
            </button>

            {/* Notifications Dropdown */}
            {notifOpen && (
              <div className="absolute right-0 mt-3 w-72 sm:w-80 bg-white border border-[#eef0f6] rounded-[24px] p-4 shadow-2xl z-50 animate-scale-in">
                <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
                  <span className="font-bold text-sm text-[#18181b]">
                    Notificações
                  </span>
                  <span className="text-[11px] font-bold text-[#6c63ff]">
                    Sincronizado
                  </span>
                </div>
                <div className="py-3 text-xs text-[#64748b] leading-relaxed">
                  <p className="text-[#18181b] font-bold">Dashboard ao vivo</p>
                  <p className="mt-0.5">
                    Projetos, Leads e Financeiro estão conectados em tempo real.
                  </p>
                  <span className="text-[10px] text-[#94a3b8] mt-2 block">
                    Agora mesmo
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2 (Tablet md..lg): Scrollable Horizontal Light Navigation Capsule */}
      <div className="hidden md:flex lg:hidden px-3 pb-2 w-full">
        <nav
          className="w-full overflow-x-auto no-scrollbar bg-white/95 backdrop-blur-md border border-[#eef0f6] rounded-full p-1 flex items-center gap-1 shadow-sm"
          aria-label="Navegação Tablet"
        >
          {navItems.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(item.href);

            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all duration-200",
                  isActive
                    ? "font-semibold bg-[#18181b] text-white shadow-sm"
                    : "font-medium text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
