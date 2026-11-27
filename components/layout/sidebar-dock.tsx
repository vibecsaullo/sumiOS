"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  LayoutGrid,
  Share2,
  Phone,
  Clock,
  Sparkles,
  HelpCircle,
  Settings,
  Sun,
  Workflow,
  MessageCircle,
  LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface DockItem {
  icon: LucideIcon;
  label: string;
  href: string;
  isMagic?: boolean;
  hasBadge?: boolean;
}

export const SidebarDock: React.FC = () => {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const [whatsappStatus, setWhatsappStatus] = useState<"disconnected" | "connected">("disconnected");
  const [whatsappUnread, setWhatsappUnread] = useState(0);

  useEffect(() => {
    const checkWppStatus = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch("/api/whatsapp/status");
        if (res.ok) {
          const data = await res.json();
          setWhatsappStatus(data.status === "connected" ? "connected" : "disconnected");
          setWhatsappUnread(data.unreadTotal || 0);
        }
      } catch {
        // ignore
      }
    };
    checkWppStatus();
    const interval = setInterval(checkWppStatus, 30000);
    return () => clearInterval(interval);
  }, []);

  const mainItems: DockItem[] = [
    { icon: Home, label: "Início", href: "/" },
    { icon: LayoutGrid, label: "Estúdio", href: "/estudio" },
    { icon: Share2, label: "Leads", href: "/leads" },
    { icon: Workflow, label: "Fluxograma", href: "/fluxograma" },
    {
      icon: MessageCircle,
      label: "WhatsApp",
      href: "/whatsapp",
      hasBadge: whatsappStatus === "connected",
    },
    { icon: Phone, label: "Clientes", href: "/clientes" },
    { icon: Clock, label: "Temporizador", href: "/timer" },
  ];

  const bottomItems: DockItem[] = [
    { icon: HelpCircle, label: "Central de Ajuda", href: "/ajuda" },
    { icon: Settings, label: "Configurações", href: "/configuracoes" },
  ];

  const mobileNavItems: DockItem[] = [
    { icon: Home, label: "Início", href: "/" },
    { icon: LayoutGrid, label: "Estúdio", href: "/estudio" },
    { icon: Share2, label: "Leads", href: "/leads" },
    {
      icon: MessageCircle,
      label: "WhatsApp",
      href: "/whatsapp",
      hasBadge: whatsappStatus === "connected",
    },
  ];

  const isConfigActive = pathname.startsWith("/configuracoes");

  return (
    <>
      {/* ─── DESKTOP VERTICAL DOCK (hidden md:flex) ─── */}
      <aside
        className={cn(
          "fixed left-4 top-4 bottom-4 w-16 rounded-[28px] hidden md:flex flex-col items-center justify-between py-5 z-40 shadow-2xl select-none",
          isHome
            ? "bg-[#131316] border border-white/[0.08]"
            : "bg-[#1e1f26] border border-black/10"
        )}
        aria-label="Barra de ferramentas lateral"
      >
        {/* Top / Main Navigation Icons */}
        <div className="flex flex-col items-center gap-2.5 w-full">
          {mainItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.label}
                href={item.href}
                title={item.label}
                className={cn(
                  "group relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200",
                  isActive
                    ? isHome
                      ? "bg-white text-[#131316] shadow-sm"
                      : "bg-[#6c63ff] text-white shadow-md shadow-[#6c63ff]/30"
                    : "text-[#94a3b8] hover:text-white hover:bg-white/[0.08]"
                )}
              >
                <Icon className="w-5 h-5" strokeWidth={1.8} />

                {/* Status Badge for WhatsApp */}
                {item.label === "WhatsApp" && (
                  <>
                    {whatsappStatus === "connected" && (
                      <span
                        className={cn(
                          "absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#16a34a] ring-2 animate-pulse",
                          isHome ? "ring-[#131316]" : "ring-[#1e1f26]"
                        )}
                      />
                    )}
                    {whatsappUnread > 0 && (
                      <span
                        className={cn(
                          "absolute -top-1 -right-1 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full border",
                          isHome
                            ? "bg-pastel-mint text-pastel-mint-text border-[#131316]"
                            : "bg-[#ff6b3d] text-white border-[#1e1f26]"
                        )}
                      >
                        {whatsappUnread}
                      </span>
                    )}
                  </>
                )}

                {/* Floating Tooltip */}
                <span className="pointer-events-none absolute left-14 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#1e1f26] border border-white/10 text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                  {item.label}
                </span>
              </Link>
            );
          })}

          {/* Magic AI Button */}
          <div className="pt-1">
            <button
              type="button"
              title="Assistente IA (Mágico)"
              className="group relative w-10 h-10 rounded-full bg-magic-gradient flex items-center justify-center text-white shadow-glow hover:scale-105 active:scale-95 transition-all duration-200"
            >
              <Sparkles className="w-5 h-5 text-white animate-pulse" strokeWidth={1.8} />

              <span className="pointer-events-none absolute left-14 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#1e1f26] border border-white/10 text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                Assistente IA
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Icons */}
        <div className="flex flex-col items-center gap-2.5 w-full">
          <div className="w-6 h-[1px] bg-white/[0.1] my-1" />

          {bottomItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname.startsWith(item.href);

            return (
              <Link
                key={item.label}
                href={item.href}
                title={item.label}
                className={cn(
                  "group relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200",
                  isActive
                    ? isHome
                      ? "bg-white text-[#131316] shadow-sm"
                      : "bg-[#6c63ff] text-white shadow-md shadow-[#6c63ff]/30"
                    : "text-[#94a3b8] hover:text-white hover:bg-white/[0.08]"
                )}
              >
                <Icon className="w-5 h-5" strokeWidth={1.8} />

                <span className="pointer-events-none absolute left-14 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#1e1f26] border border-white/10 text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            title={isHome ? "Modo Escuro Ativo" : "Modo Claro SumiOS"}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#94a3b8] hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <Sun className="w-4 h-4" strokeWidth={1.8} />
          </button>

          <div className="pt-1">
            <div className="w-9 h-9 rounded-full bg-pastel-mint text-pastel-mint-text font-bold text-xs flex items-center justify-center shadow-md ring-2 ring-white/10">
              SS
            </div>
          </div>
        </div>
      </aside>

      {/* ─── MOBILE FLOATING BOTTOM NAVIGATION BAR (flex md:hidden) ─── */}
      <nav
        className={cn(
          "fixed bottom-3 left-3 right-3 h-14 backdrop-blur-xl border border-white/10 rounded-full px-3 flex md:hidden items-center justify-around z-50 shadow-2xl select-none",
          isHome ? "bg-[#131316]/95" : "bg-[#1e1f26]/95"
        )}
        aria-label="Navegação inferior mobile"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

          return (
            <Link
              key={item.label}
              href={item.href}
              aria-label={item.label}
              className={cn(
                "relative w-10 h-10 rounded-full flex items-center justify-center transition-colors",
                isActive
                  ? isHome
                    ? "bg-white text-[#131316] shadow-sm"
                    : "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#94a3b8] hover:text-white active:bg-white/[0.08]"
              )}
            >
              <Icon className="w-5 h-5" strokeWidth={1.8} />

              {item.label === "WhatsApp" && (
                <>
                  {whatsappStatus === "connected" && (
                    <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#16a34a] ring-2 ring-[#1e1f26]" />
                  )}
                  {whatsappUnread > 0 && (
                    <span className="absolute -top-1 -right-1 bg-[#ff6b3d] text-white text-[9px] font-extrabold px-1.5 py-0.2 rounded-full border border-[#1e1f26]">
                      {whatsappUnread}
                    </span>
                  )}
                </>
              )}
            </Link>
          );
        })}

        {/* IA Mágico Mobile Button */}
        <button
          type="button"
          aria-label="Assistente IA"
          className="w-10 h-10 rounded-full bg-magic-gradient flex items-center justify-center text-white shadow-glow active:scale-95 transition-transform"
        >
          <Sparkles className="w-5 h-5 text-white" strokeWidth={1.8} />
        </button>

        {/* Configurações Mobile Button */}
        <Link
          href="/configuracoes"
          aria-label="Configurações"
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center transition-colors",
            isConfigActive
              ? isHome
                ? "bg-white text-[#131316] shadow-sm"
                : "bg-[#6c63ff] text-white shadow-sm"
              : "text-[#94a3b8] hover:text-white active:bg-white/[0.08]"
          )}
        >
          <Settings className="w-5 h-5" strokeWidth={1.8} />
        </Link>
      </nav>
    </>
  );
};
