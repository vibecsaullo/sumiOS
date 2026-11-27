"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Infinity as InfinityIcon,
  Plus,
  MessageSquare,
  Bell,
  ChevronDown,
  User,
  ShieldCheck,
  CreditCard,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface TopNavbarProps {
  onOpenCreate?: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({ onOpenCreate }) => {
  const pathname = usePathname();
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const navItems = [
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
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
      if (
        notifRef.current &&
        !notifRef.current.contains(e.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  return (
    <header className="w-full select-none relative z-30">
      {/* Row 1: Brand, Desktop Nav Capsule & Global Actions */}
      <div className="w-full flex items-center justify-between px-4 py-3 md:px-6 lg:px-8 md:py-5">
        {/* Left: Brand / Logo */}
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 group"
            title="Ir para o Início"
          >
            <div className="w-9 h-9 rounded-full bg-white/10 border border-white/10 flex items-center justify-center text-white transition-all duration-200 group-hover:bg-white/20 group-hover:border-white/25 shadow-sm shrink-0">
              <InfinityIcon className="w-5 h-5 text-white" strokeWidth={2} />
            </div>
            <span className="font-bold text-base sm:text-lg tracking-tight text-white">
              Sumi<span className="text-pastel-lavender-accent">OS</span>
            </span>
          </Link>
        </div>

        {/* Center (Desktop lg:): Floating Navigation Capsule */}
        <nav
          className="hidden lg:flex items-center gap-1 bg-[#18191e] border border-white/[0.08] rounded-full p-1.5 shadow-xl overflow-x-auto max-w-[calc(100vw-420px)] no-scrollbar"
          aria-label="Navegação Central"
        >
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/" && pathname.startsWith(item.href));

            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "px-4 py-2 rounded-full text-[13.5px] whitespace-nowrap transition-all duration-200",
                  isActive
                    ? "font-semibold bg-white text-[#131316] shadow-sm"
                    : "font-medium text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Global Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* + Criar Button */}
          <button
            type="button"
            onClick={onOpenCreate}
            className="bg-white text-[#131316] font-semibold text-xs sm:text-[13.5px] px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-full hover:bg-neutral-100 active:scale-95 transition-all duration-200 shadow-sm flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#131316]" strokeWidth={2.4} />
            <span>Criar</span>
          </button>

          {/* Chat / Messages Button (hidden on very small mobile to save space) */}
          <Link
            href="/whatsapp"
            title="WhatsApp do estúdio"
            className="hidden sm:flex w-10 h-10 rounded-full border border-white/10 bg-[#18191e]/50 hover:bg-[#18191e] hover:border-white/20 items-center justify-center text-[#a1a1aa] hover:text-white transition-all cursor-pointer shrink-0"
          >
            <MessageSquare className="w-4 h-4" strokeWidth={1.8} />
          </Link>

          {/* Notifications Button */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
              title="Notificações"
              className={cn(
                "w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-white/10 bg-[#18191e]/50 hover:bg-[#18191e] hover:border-white/20 flex items-center justify-center text-[#a1a1aa] hover:text-white transition-all relative cursor-pointer",
                notifOpen && "border-white/25 bg-[#18191e] text-white"
              )}
            >
              <Bell className="w-4 h-4" strokeWidth={1.8} />
              <span className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 w-2 h-2 rounded-full bg-pastel-mint-accent ring-2 ring-[#0e0e11]" />
            </button>

            {/* Notifications Dropdown */}
            {notifOpen && (
              <div className="absolute right-0 mt-3 w-72 sm:w-80 bg-[#18191e] border border-white/[0.12] rounded-[24px] p-4 shadow-2xl z-50 animate-scale-in">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <span className="font-semibold text-sm text-white">
                    Notificações
                  </span>
                  <span className="text-[11px] font-medium text-pastel-mint-accent">
                    1 nova
                  </span>
                </div>
                <div className="py-3 text-xs text-[#a1a1aa] leading-relaxed">
                  <p className="text-white font-medium">Estúdio iniciado!</p>
                  <p className="mt-0.5">
                    Seu ambiente operacional SumiOS está pronto para receber seu
                    primeiro projeto.
                  </p>
                  <span className="text-[10px] text-[#71717a] mt-2 block">
                    Agora mesmo
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* User Profile Chip */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setProfileOpen(!profileOpen)}
              className={cn(
                "flex items-center gap-1.5 sm:gap-2 pl-1.5 pr-2 sm:pl-2 sm:pr-3 py-1 sm:py-1.5 rounded-full bg-[#18191e] border border-white/10 hover:border-white/20 text-white text-[13.5px] transition-all cursor-pointer",
                profileOpen && "border-white/30 bg-[#22232a]"
              )}
            >
              <div className="w-7 h-7 rounded-full bg-[#7c5cfc]/30 border border-[#7c5cfc]/50 text-white text-xs font-bold flex items-center justify-center shrink-0">
                S
              </div>
              <span className="font-medium text-[13.5px] max-w-[120px] truncate hidden sm:inline">
                Saullo VibeCoder
              </span>
              <ChevronDown
                className={cn(
                  "w-3.5 h-3.5 text-[#71717a] transition-transform duration-200",
                  profileOpen && "rotate-180"
                )}
                strokeWidth={1.8}
              />
            </button>

            {/* User Profile Menu */}
            {profileOpen && (
              <div className="absolute right-0 mt-3 w-56 bg-[#18191e] border border-white/[0.12] rounded-[24px] p-2 shadow-2xl z-50 animate-scale-in">
                <div className="px-3.5 py-2.5 border-b border-white/[0.08]">
                  <p className="text-sm font-bold text-white">Saullo Sumiyoshi</p>
                  <p className="text-xs text-[#71717a]">saullo@vibecoder.com</p>
                </div>

                <div className="py-1.5">
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#a1a1aa] hover:text-white hover:bg-white/[0.06] transition-colors flex items-center gap-2.5"
                  >
                    <User className="w-4 h-4" strokeWidth={1.8} />
                    <span>Perfil do Operador</span>
                  </button>
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#a1a1aa] hover:text-white hover:bg-white/[0.06] transition-colors flex items-center gap-2.5"
                  >
                    <CreditCard className="w-4 h-4" strokeWidth={1.8} />
                    <span>Plano & Assinatura</span>
                  </button>
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#a1a1aa] hover:text-white hover:bg-white/[0.06] transition-colors flex items-center gap-2.5"
                  >
                    <ShieldCheck className="w-4 h-4" strokeWidth={1.8} />
                    <span>Segurança</span>
                  </button>
                </div>

                <div className="pt-1.5 border-t border-white/[0.08]">
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-pastel-coral-accent hover:bg-pastel-coral/10 transition-colors flex items-center gap-2.5"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.8} />
                    <span>Sair da Sessão</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2 (Mobile / Tablet < lg): Scrollable Horizontal Navigation Capsule */}
      <div className="flex lg:hidden px-3 pb-2 w-full">
        <nav
          className="w-full overflow-x-auto no-scrollbar bg-[#18191e] border border-white/[0.08] rounded-full p-1 flex items-center gap-1 shadow-xl"
          aria-label="Navegação Mobile"
        >
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== "/" && pathname.startsWith(item.href));

            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all duration-200",
                  isActive
                    ? "font-semibold bg-white text-[#131316] shadow-sm"
                    : "font-medium text-[#a1a1aa] hover:text-white hover:bg-white/[0.05]"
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
