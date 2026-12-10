"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  fetchSharedWhatsAppStatus,
  subscribeWhatsAppStatus,
} from "@/lib/whatsapp/status-store";
import {
  Home,
  LayoutGrid,
  Share2,
  Phone,
  FileText,
  HelpCircle,
  Settings,
  Workflow,
  MessageCircle,
  MoreHorizontal,
  Calendar,
  Wallet,
  FolderOpen,
  ClipboardList,
  Mail,
  X,
  User,
  Users,
  CreditCard,
  ShieldCheck,
  LogOut,
  BarChart3,
  Building2,
  Check,
  Plus,
  Infinity as InfinityIcon,
  LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { canAccessRoute } from "@/lib/auth/rbac";

interface DockItem {
  icon: LucideIcon;
  label: string;
  href: string;
  hasBadge?: boolean;
}

export const SidebarDock: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const {
    profile,
    organizations,
    activeOrganizationId,
    activeRole,
    allowedModules,
    switchWorkspace,
    createWorkspace,
    signOut,
  } = useAuthProfile();
  const displayName = profile?.full_name?.trim() || "Operador";
  const displayEmail = profile?.email || "";
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "O";

  const [whatsappStatus, setWhatsappStatus] = useState<"disconnected" | "connected">("disconnected");
  const [whatsappUnread, setWhatsappUnread] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [createWsOpen, setCreateWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [creatingWs, setCreatingWs] = useState(false);
  const [createWsError, setCreateWsError] = useState<string | null>(null);
  const [switchingWsId, setSwitchingWsId] = useState<string | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const desktopMoreRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
      if (desktopMoreRef.current && !desktopMoreRef.current.contains(e.target as Node)) {
        setDesktopMoreOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setDesktopMoreOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  useEffect(() => {
    setMoreOpen(false);
    setDesktopMoreOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const unsub = subscribeWhatsAppStatus((st) => {
      setWhatsappStatus(st.status === "connected" ? "connected" : "disconnected");
      setWhatsappUnread(st.unreadTotal || 0);
    });
    const checkWppStatus = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const st = await fetchSharedWhatsAppStatus();
      if (st) {
        setWhatsappStatus(st.status === "connected" ? "connected" : "disconnected");
        setWhatsappUnread(st.unreadTotal || 0);
      }
    };
    void checkWppStatus();
    const interval = setInterval(checkWppStatus, 30000);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, []);

  const mainItems: DockItem[] = (
    [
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
      { icon: FileText, label: "Contratos", href: "/contratos" },
      { icon: Users, label: "Equipe", href: "/equipe" },
    ] as DockItem[]
  ).filter((item) => !activeRole || canAccessRoute(activeRole, item.href, allowedModules));

  const bottomItems: DockItem[] = [
    { icon: HelpCircle, label: "Central de Ajuda", href: "/ajuda" },
    { icon: Settings, label: "Configurações", href: "/configuracoes" },
  ];

  const mobileNavItems: DockItem[] = (
    [
      { icon: Home, label: "Início", href: "/" },
      { icon: LayoutGrid, label: "Estúdio", href: "/estudio" },
      { icon: Share2, label: "Leads", href: "/leads" },
      {
        icon: MessageCircle,
        label: "WhatsApp",
        href: "/whatsapp",
        hasBadge: whatsappStatus === "connected",
      },
    ] as DockItem[]
  ).filter((item) => !activeRole || canAccessRoute(activeRole, item.href, allowedModules));

  const moreFunctionsItems: DockItem[] = (
    [
      { icon: BarChart3, label: "Relatórios", href: "/relatorios" },
      { icon: Calendar, label: "Calendário", href: "/calendario" },
      { icon: Wallet, label: "Financeiro", href: "/financeiro" },
      { icon: FolderOpen, label: "Documentos", href: "/documentos" },
      { icon: Phone, label: "Clientes", href: "/clientes" },
      { icon: ClipboardList, label: "Formulários", href: "/formularios" },
      { icon: Mail, label: "E-mail", href: "/email" },
      { icon: Workflow, label: "Fluxograma", href: "/fluxograma" },
      { icon: Users, label: "Equipe", href: "/equipe" },
      { icon: HelpCircle, label: "Ajuda", href: "/ajuda" },
    ] as DockItem[]
  ).filter((item) => !activeRole || canAccessRoute(activeRole, item.href, allowedModules));

  const isMoreActive = moreFunctionsItems.some((item) => pathname.startsWith(item.href));

  return (
    <>
      {/* ─── DESKTOP FULL-HEIGHT PURPLE RAIL (hidden md:flex) ─── */}
      <aside
        className="fixed left-0 top-0 bottom-0 w-[64px] hidden md:flex flex-col items-center justify-between py-3.5 bg-[#5b4bff] z-40 select-none"
        aria-label="Barra de ferramentas lateral"
      >
        {/* Top Group: Logo + Main Icons + "..." */}
        <div className="w-full flex flex-col items-center gap-1.5 px-1.5">
          <Link
            href="/"
            title="SumiOS — Início"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors mb-1"
          >
            <InfinityIcon className="w-6 h-6 text-white" strokeWidth={2.3} />
          </Link>

          {mainItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.label}
                href={item.href}
                onMouseEnter={() => router.prefetch(item.href)}
                title={item.label}
                className={cn(
                  "group relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200",
                  isActive
                    ? "bg-white text-[#5b4bff] shadow-md"
                    : "text-white/85 hover:text-white hover:bg-white/15"
                )}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={2} />

                {/* Status Badge for WhatsApp */}
                {item.label === "WhatsApp" && (
                  <>
                    {whatsappStatus === "connected" && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#22c55e] ring-2 ring-[#5b4bff] animate-pulse" />
                    )}
                    {whatsappUnread > 0 && (
                      <span className="absolute -top-1 -right-1 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full border bg-[#ff4d2e] text-white border-[#5b4bff] shadow-xs">
                        {whatsappUnread}
                      </span>
                    )}
                  </>
                )}

                {/* Floating Tooltip */}
                <span className="pointer-events-none absolute left-14 px-3 py-1 rounded-full text-xs font-semibold bg-[#18181b] text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                  {item.label}
                </span>
              </Link>
            );
          })}

          {/* Botão "..." para abrir todas as abas e funcionalidades na lateral */}
          <div className="relative" ref={desktopMoreRef}>
            <button
              type="button"
              onClick={() => setDesktopMoreOpen((prev) => !prev)}
              title="Mais abas e funcionalidades"
              aria-label="Mais abas e funcionalidades"
              className={cn(
                "group relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer",
                desktopMoreOpen || isMoreActive
                  ? "bg-white text-[#5b4bff] shadow-md"
                  : "text-white/85 hover:text-white hover:bg-white/15"
              )}
            >
              {desktopMoreOpen ? (
                <X className="w-[18px] h-[18px]" strokeWidth={2.2} />
              ) : (
                <MoreHorizontal className="w-[18px] h-[18px]" strokeWidth={2.2} />
              )}

              {!desktopMoreOpen && (
                <span className="pointer-events-none absolute left-14 px-3 py-1 rounded-full text-xs font-semibold bg-[#18181b] text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                  Mais abas
                </span>
              )}
            </button>

            {desktopMoreOpen && (
              <div className="fixed left-[74px] bottom-5 w-[316px] max-w-[calc(100vw-96px)] max-h-[calc(100dvh-32px)] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] p-3.5 shadow-2xl z-50 animate-scale-in">
                <div className="px-2 pb-2 mb-2.5 border-b border-[#eef0f6] flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#18181b] tracking-wide">
                    Abas & Funcionalidades
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {moreFunctionsItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        onMouseEnter={() => router.prefetch(item.href)}
                        onClick={() => setDesktopMoreOpen(false)}
                        className={cn(
                          "flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-2xl text-[11px] font-semibold text-center leading-tight transition-all",
                          isActive
                            ? "bg-[#5b4bff] text-white shadow-sm"
                            : "text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                        )}
                      >
                        <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                        <span className="w-full truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Group: Ajuda, Config + Avatar */}
        <div className="w-full flex flex-col items-center gap-1.5 px-1.5">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname.startsWith(item.href);

            return (
              <Link
                key={item.label}
                href={item.href}
                onMouseEnter={() => router.prefetch(item.href)}
                title={item.label}
                className={cn(
                  "group relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200",
                  isActive
                    ? "bg-white text-[#5b4bff] shadow-md"
                    : "text-white/85 hover:text-white hover:bg-white/15"
                )}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={2} />

                <span className="pointer-events-none absolute left-14 px-3 py-1 rounded-full text-xs font-semibold bg-[#18181b] text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-xl z-50">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <div className="pt-1 relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              title={displayName}
              className={cn(
                "w-9 h-9 rounded-full bg-white/20 text-white font-bold text-xs flex items-center justify-center shadow-sm ring-2 transition-all cursor-pointer overflow-hidden",
                profileOpen
                  ? "ring-white scale-105"
                  : "ring-white/80 hover:ring-white"
              )}
            >
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </button>

            {profileOpen && (
              <div className="absolute left-14 bottom-0 w-72 bg-white border border-[#eef0f6] rounded-[24px] p-2 shadow-2xl z-50 animate-scale-in text-left">
                <div className="px-3.5 py-2.5 border-b border-[#eef0f6]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#18181b] truncate">{displayName}</p>
                    {(activeRole || profile?.role_title) && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#f1effe] text-[#6c63ff] shrink-0">
                        {activeRole || profile?.role_title}
                      </span>
                    )}
                  </div>
                  {displayEmail && (
                    <p className="text-xs text-[#64748b] truncate mt-0.5">{displayEmail}</p>
                  )}
                </div>

                {/* Seção Workspaces reais */}
                <div className="py-2 border-b border-[#eef0f6]">
                  <span className="px-3.5 pb-1 block text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
                    Workspaces
                  </span>
                  <div className="space-y-0.5 max-h-40 overflow-y-auto no-scrollbar">
                    {organizations.length === 0 ? (
                      <p className="px-3.5 py-1.5 text-xs text-[#94a3b8]">
                        Nenhum workspace encontrado
                      </p>
                    ) : (
                      organizations.map((org) => {
                        const isActiveWs = org.id === activeOrganizationId;
                        const isSwitching = switchingWsId === org.id;
                        return (
                          <button
                            key={org.id}
                            type="button"
                            disabled={isActiveWs || Boolean(switchingWsId)}
                            onClick={async () => {
                              setSwitchingWsId(org.id);
                              await switchWorkspace(org.id);
                              setSwitchingWsId(null);
                              setProfileOpen(false);
                            }}
                            className={cn(
                              "w-full text-left px-3.5 py-2 rounded-2xl text-[13px] transition-colors flex items-center justify-between gap-2 cursor-pointer",
                              isActiveWs
                                ? "bg-[#f1effe] text-[#18181b] font-semibold"
                                : "text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] font-medium"
                            )}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Building2
                                className={cn(
                                  "w-3.5 h-3.5 shrink-0",
                                  isActiveWs ? "text-[#6c63ff]" : "text-[#94a3b8]"
                                )}
                                strokeWidth={1.9}
                              />
                              <span className="truncate">{org.name}</span>
                            </span>
                            {isActiveWs && (
                              <Check className="w-3.5 h-3.5 text-[#6c63ff] shrink-0" strokeWidth={2.4} />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setCreateWsError(null);
                      setNewWsName("");
                      setCreateWsOpen(true);
                    }}
                    className="mt-1 w-full text-left px-3.5 py-1.5 rounded-full text-xs font-bold text-[#6c63ff] hover:bg-[#f1effe] transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.3} />
                    <span>Criar novo workspace</span>
                  </button>
                </div>

                <div className="py-1.5">
                  <Link
                    href="/perfil"
                    onClick={() => setProfileOpen(false)}
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] transition-colors flex items-center gap-2.5 font-medium"
                  >
                    <User className="w-4 h-4 text-[#6c63ff]" strokeWidth={1.8} />
                    <span>Editar perfil</span>
                  </Link>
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
                  <Link
                    href="/configuracoes"
                    onClick={() => setProfileOpen(false)}
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] transition-colors flex items-center gap-2.5 font-medium"
                  >
                    <Settings className="w-4 h-4 text-[#6c63ff]" strokeWidth={1.8} />
                    <span>Configurações</span>
                  </Link>
                </div>

                <div className="pt-1.5 border-t border-[#eef0f6]">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      signOut();
                    }}
                    className="w-full text-left px-3.5 py-2 rounded-full text-[13px] text-red-600 hover:bg-red-50 transition-colors flex items-center gap-2.5 font-semibold cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.8} />
                    <span>Sair da Sessão</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ─── MOBILE FLOATING BOTTOM NAVIGATION BAR (flex md:hidden) ─── */}
      <nav
        className="fixed bottom-3 left-3 right-3 h-14 backdrop-blur-xl border border-[#eef0f6] rounded-full px-3 flex md:hidden items-center justify-around z-20 shadow-[0_10px_30px_rgba(24,24,27,0.1)] select-none bg-white/95"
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
                  ? "bg-[#18181b] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] active:bg-[#f4f5f9]"
              )}
            >
              <Icon className="w-5 h-5" strokeWidth={1.8} />

              {item.label === "WhatsApp" && (
                <>
                  {whatsappStatus === "connected" && (
                    <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#16a34a] ring-2 ring-white" />
                  )}
                  {whatsappUnread > 0 && (
                    <span className="absolute -top-1 -right-1 bg-[#ff6b3d] text-white text-[9px] font-extrabold px-1.5 py-0.2 rounded-full border border-white">
                      {whatsappUnread}
                    </span>
                  )}
                </>
              )}
            </Link>
          );
        })}

        {/* Contratos Mobile Button */}
        <Link
          href="/contratos"
          aria-label="Contratos"
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center transition-colors",
            pathname.startsWith("/contratos")
              ? "bg-[#18181b] text-white shadow-sm"
              : "text-[#64748b] hover:text-[#18181b] active:bg-[#f4f5f9]"
          )}
        >
          <FileText className="w-5 h-5" strokeWidth={1.8} />
        </Link>

        {/* Mais funções Mobile Button */}
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-label="Mais funções"
            title="Mais funções"
            className={cn(
              "w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer",
              moreOpen || isMoreActive
                ? "bg-[#18181b] text-white shadow-sm"
                : "text-[#64748b] hover:text-[#18181b] active:bg-[#f4f5f9]"
            )}
          >
            {moreOpen ? (
              <X className="w-5 h-5" strokeWidth={1.8} />
            ) : (
              <MoreHorizontal className="w-5 h-5" strokeWidth={1.8} />
            )}
          </button>

          {moreOpen && (
            <div className="absolute bottom-16 right-0 w-[260px] bg-white border border-[#eef0f6] rounded-[24px] p-3 shadow-2xl z-50 animate-scale-in">
              <div className="px-2 pb-2 mb-2 border-b border-[#eef0f6] flex items-center justify-between">
                <span className="text-xs font-bold text-[#18181b] tracking-wide">
                  Mais funções
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {moreFunctionsItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className={cn(
                        "flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-2xl text-[11px] font-medium transition-all",
                        isActive
                          ? "bg-[#6c63ff] text-white shadow-sm"
                          : "text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9]"
                      )}
                    >
                      <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                      <span className="truncate max-w-full">{item.label}</span>
                    </Link>
                  );
                })}
              </div>

              {/* Conta / Configurações / Sair no mobile */}
              <div className="mt-2.5 pt-2.5 border-t border-[#eef0f6] flex items-center justify-between gap-2 px-1">
                <Link
                  href="/perfil"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2 min-w-0 text-[#18181b] hover:text-[#6c63ff]"
                >
                  <span className="w-7 h-7 rounded-full bg-[#ece8fd] text-[#4c1d95] font-bold text-[10px] flex items-center justify-center shrink-0 overflow-hidden">
                    {profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={displayName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                  </span>
                  <span className="text-xs font-semibold truncate">{displayName}</span>
                </Link>
                <div className="flex items-center gap-1 shrink-0">
                  <Link
                    href="/configuracoes"
                    onClick={() => setMoreOpen(false)}
                    title="Configurações"
                    className="w-7 h-7 rounded-full text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9] flex items-center justify-center"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      signOut();
                    }}
                    title="Sair da Sessão"
                    className="w-7 h-7 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </nav>

      {/* ─── MODAL: CRIAR NOVO WORKSPACE ─── */}
      {createWsOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 overflow-y-auto select-none animate-fade-in">
            <div
              className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
              onClick={() => !creatingWs && setCreateWsOpen(false)}
            />
            <div className="relative my-auto w-full max-w-md bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 shadow-2xl z-10 animate-scale-in text-[#18181b]">
              <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
                    <Building2 className="w-4 h-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#18181b] tracking-tight">
                      Criar novo workspace
                    </h3>
                    <p className="text-xs text-[#64748b]">
                      Organize clientes, leads e finanças em uma nova organização.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !creatingWs && setCreateWsOpen(false)}
                  className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const trimmed = newWsName.trim();
                  if (!trimmed) {
                    setCreateWsError("Informe o nome do workspace.");
                    return;
                  }
                  setCreatingWs(true);
                  setCreateWsError(null);
                  const res = await createWorkspace(trimmed);
                  setCreatingWs(false);
                  if (!res.ok) {
                    setCreateWsError(res.error || "Não foi possível criar o workspace.");
                    return;
                  }
                  setCreateWsOpen(false);
                }}
                className="space-y-4 pt-4"
              >
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#64748b] mb-1.5">
                    Nome do Workspace
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    placeholder="Ex: Agência Sumi, Studio Alpha..."
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-colors"
                  />
                  {createWsError && (
                    <p className="text-xs font-semibold text-red-600 mt-1.5">
                      {createWsError}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={creatingWs}
                    onClick={() => setCreateWsOpen(false)}
                    className="px-4 py-2 rounded-full text-xs font-bold text-[#64748b] hover:bg-[#f4f5f9] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creatingWs}
                    className="px-5 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    {creatingWs ? "Criando..." : "Criar workspace"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
