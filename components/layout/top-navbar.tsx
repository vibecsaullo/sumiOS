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
  const isSubPage = pathname !== "/";
  const [isHovered, setIsHovered] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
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

  const activePageLabel = (() => {
    const match = navItems.find(
      (item) => pathname === item.href || pathname.startsWith(item.href)
    );
    if (match) return match.label;
    if (pathname.startsWith("/contratos")) return "Contratos";
    if (pathname.startsWith("/configuracoes")) return "Configurações";
    if (pathname.startsWith("/ajuda")) return "Ajuda";
    return "Menu";
  })();

  useEffect(() => {
    setIsHovered(false);
    setProfileOpen(false);
    setNotifOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(e.target as Node)
      ) {
        setIsHovered(false);
      }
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

  const isExpanded = !isSubPage || isHovered || profileOpen || notifOpen;

  return (
    <header
      ref={headerRef}
      onMouseEnter={() => {
        if (isSubPage) setIsHovered(true);
      }}
      onMouseLeave={() => {
        if (isSubPage && !profileOpen && !notifOpen) setIsHovered(false);
      }}
      className={cn(
        "w-full select-none relative z-30",
        isSubPage ? "h-12 flex items-center justify-center" : ""
      )}
    >
      {/* Collapsed Minimalist Floating Pill (Subpages only) */}
      {isSubPage && !isExpanded && (
        <button
          type="button"
          onClick={() => setIsHovered(true)}
          aria-label="Abrir barra de navegação"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-[#eef0f6] shadow-sm hover:shadow-md hover:border-[#6c63ff]/30 transition-all duration-200 cursor-pointer"
        >
          <span className="w-5 h-5 rounded-full bg-[#1e1f26] text-white flex items-center justify-center shrink-0">
            <InfinityIcon className="w-3 h-3 text-white" strokeWidth={2.3} />
          </span>
          <span className="text-xs font-extrabold text-[#18181b] tracking-tight">
            {activePageLabel}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-[#64748b]" />
        </button>
      )}

      {/* Row 1: Brand, Desktop Nav Capsule & Global Actions */}
      <div
        className={cn(
          "w-full flex items-center justify-between px-4 py-3 md:px-6 lg:px-8 md:py-5 transition-all duration-200",
          isSubPage
            ? isExpanded
              ? "fixed top-0 left-0 right-0 md:pl-28 bg-[#f8f9fc]/95 backdrop-blur-xl border-b border-[#eef0f6] shadow-lg z-40 opacity-100 translate-y-0"
              : "fixed top-0 left-0 right-0 md:pl-28 pointer-events-none opacity-0 -translate-y-3 z-40"
            : ""
        )}
      >
        {/* Left: Brand / Logo */}
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 group"
            title="Ir para o Início"
          >
            <div className="w-9 h-9 rounded-full bg-[#1e1f26] text-white flex items-center justify-center transition-all duration-200 group-hover:bg-[#6c63ff] shadow-sm shrink-0">
              <InfinityIcon className="w-5 h-5 text-white" strokeWidth={2.2} />
            </div>
            <span className="font-extrabold text-base sm:text-lg tracking-tight text-[#18181b]">
              Sumi<span className="text-[#6c63ff]">OS</span>
            </span>
          </Link>
        </div>

        {/* Center (Desktop lg:): Floating Light Navigation Capsule */}
        <nav
          className="hidden lg:flex items-center gap-1 bg-white border border-[#eef0f6] rounded-full p-1.5 shadow-sm overflow-x-auto max-w-[calc(100vw-420px)] no-scrollbar"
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
                    ? "font-semibold bg-[#6c63ff] text-white shadow-sm"
                    : "font-medium text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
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
            className="bg-[#6c63ff] hover:bg-[#5a52e0] text-white font-semibold text-xs sm:text-[13.5px] px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-full active:scale-95 transition-all duration-200 shadow-sm flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" strokeWidth={2.4} />
            <span>Criar</span>
          </button>

          {/* Chat / Messages Button */}
          <Link
            href="/whatsapp"
            title="WhatsApp do estúdio"
            className="hidden sm:flex w-10 h-10 rounded-full border border-[#eef0f6] bg-white hover:bg-[#f1effe] hover:border-[#6c63ff]/30 items-center justify-center text-[#475569] hover:text-[#6c63ff] transition-all cursor-pointer shrink-0 shadow-2xs"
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
                "w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#eef0f6] bg-white hover:bg-[#f4f5f9] flex items-center justify-center text-[#475569] hover:text-[#18181b] transition-all relative cursor-pointer shadow-2xs",
                notifOpen && "border-[#6c63ff]/40 bg-[#f1effe] text-[#6c63ff]"
              )}
            >
              <Bell className="w-4 h-4" strokeWidth={1.8} />
              <span className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 w-2 h-2 rounded-full bg-[#ff6b3d] ring-2 ring-white" />
            </button>

            {/* Notifications Dropdown */}
            {notifOpen && (
              <div className="absolute right-0 mt-3 w-72 sm:w-80 bg-white border border-[#eef0f6] rounded-[24px] p-4 shadow-2xl z-50 animate-scale-in">
                <div className="flex items-center justify-between pb-3 border-b border-[#eef0f6]">
                  <span className="font-bold text-sm text-[#18181b]">
                    Notificações
                  </span>
                  <span className="text-[11px] font-bold text-[#6c63ff]">
                    1 nova
                  </span>
                </div>
                <div className="py-3 text-xs text-[#64748b] leading-relaxed">
                  <p className="text-[#18181b] font-bold">Estúdio iniciado!</p>
                  <p className="mt-0.5">
                    Seu ambiente operacional SumiOS está pronto para receber seu
                    primeiro projeto.
                  </p>
                  <span className="text-[10px] text-[#94a3b8] mt-2 block">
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
                "flex items-center gap-1.5 sm:gap-2 pl-1.5 pr-2 sm:pl-2 sm:pr-3 py-1 sm:py-1.5 rounded-full bg-white border border-[#eef0f6] hover:border-[#d8dce8] text-[#18181b] text-[13.5px] transition-all cursor-pointer shadow-2xs",
                profileOpen && "border-[#6c63ff]/40 bg-[#f1effe]"
              )}
            >
              <div className="w-7 h-7 rounded-full bg-[#ece8fd] text-[#4c1d95] text-xs font-extrabold flex items-center justify-center shrink-0">
                S
              </div>
              <span className="font-semibold text-[13.5px] text-[#18181b] max-w-[120px] truncate hidden sm:inline">
                Saullo VibeCoder
              </span>
              <ChevronDown
                className={cn(
                  "w-3.5 h-3.5 text-[#64748b] transition-transform duration-200",
                  profileOpen && "rotate-180"
                )}
                strokeWidth={1.8}
              />
            </button>

            {/* User Profile Menu */}
            {profileOpen && (
              <div className="absolute right-0 mt-3 w-56 bg-white border border-[#eef0f6] rounded-[24px] p-2 shadow-2xl z-50 animate-scale-in">
                <div className="px-3.5 py-2.5 border-b border-[#eef0f6]">
                  <p className="text-sm font-bold text-[#18181b]">Saullo Sumiyoshi</p>
                  <p className="text-xs text-[#64748b]">saullo@vibecoder.com</p>
                </div>

                <div className="py-1.5">
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] transition-colors flex items-center gap-2.5 font-medium"
                  >
                    <User className="w-4 h-4 text-[#6c63ff]" strokeWidth={1.8} />
                    <span>Perfil do Operador</span>
                  </button>
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] transition-colors flex items-center gap-2.5 font-medium"
                  >
                    <CreditCard className="w-4 h-4 text-[#6c63ff]" strokeWidth={1.8} />
                    <span>Plano & Assinatura</span>
                  </button>
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] transition-colors flex items-center gap-2.5 font-medium"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#6c63ff]" strokeWidth={1.8} />
                    <span>Segurança</span>
                  </button>
                </div>

                <div className="pt-1.5 border-t border-[#eef0f6]">
                  <button
                    type="button"
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-red-600 hover:bg-red-50 transition-colors flex items-center gap-2.5 font-semibold"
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

      {/* Row 2 (Mobile / Tablet < lg): Scrollable Horizontal Light Navigation Capsule */}
      <div className="flex lg:hidden px-3 pb-2 w-full">
        <nav
          className="w-full overflow-x-auto no-scrollbar bg-white border border-[#eef0f6] rounded-full p-1 flex items-center gap-1 shadow-sm"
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
                    ? "font-semibold bg-[#6c63ff] text-white shadow-sm"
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
