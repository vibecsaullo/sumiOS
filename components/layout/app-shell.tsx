"use client";

import React, { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { SidebarDock } from "./sidebar-dock";
import { TopNavbar } from "./top-navbar";
import { MotionRoot, RouteTransition } from "@/components/motion";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { canAccessRoute } from "@/lib/auth/rbac";

const QuickCreateModal = dynamic(
  () => import("@/components/modals/quick-create-modal").then((m) => m.QuickCreateModal),
  { ssr: false }
);

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const pathname = usePathname();
  const { activeRole, allowedModules } = useAuthProfile();
  const disableMotion =
    pathname?.startsWith("/email") || pathname?.startsWith("/whatsapp");
  const isRouteBlocked = Boolean(
    activeRole && !canAccessRoute(activeRole, pathname || "/", allowedModules)
  );

  if (
    pathname?.startsWith("/whatsapp") ||
    pathname?.startsWith("/fluxograma") ||
    pathname?.startsWith("/login") ||
    pathname?.startsWith("/cadastro") ||
    pathname?.startsWith("/recuperar-senha") ||
    pathname?.startsWith("/onboarding") ||
    pathname?.startsWith("/convite")
  ) {
    if (isRouteBlocked && (pathname?.startsWith("/whatsapp") || pathname?.startsWith("/fluxograma"))) {
      return (
        <div className="min-h-dvh w-full bg-[#f8f9fc] text-[#18181b] font-sans antialiased flex items-center justify-center p-6">
          <div className="bg-white border border-[#eef0f6] rounded-[24px] p-8 text-center max-w-md w-full">
            <h2 className="text-lg font-extrabold text-[#18181b]">Acesso restrito</h2>
            <p className="text-xs text-[#64748b] mt-1.5 leading-relaxed">
              Seu nível de permissão neste workspace não inclui acesso a este módulo.
            </p>
            <Link
              href="/"
              className="inline-flex items-center justify-center mt-5 px-5 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold transition-colors"
            >
              Voltar ao Dashboard
            </Link>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-dvh w-full bg-[#f8f9fc] text-[#18181b] font-sans antialiased overflow-hidden selection:bg-[#6c63ff]/20">
        {children}
      </div>
    );
  }

  return (
    <MotionRoot>
      <div className="relative min-h-dvh bg-[#f8f9fc] md:bg-[#5b4bff] text-[#18181b] font-sans antialiased overflow-x-hidden selection:bg-[#5b4bff]/20">
        {/* Full-Height Saturated Purple Left Rail */}
        <SidebarDock />

        {/* Main Content Area with Rounded Inner Cutout */}
        <div className="relative flex flex-col min-h-dvh min-w-0 pl-0 md:pl-[64px]">
          <div className="flex-1 flex flex-col min-h-dvh min-w-0 bg-[#f8f9fc] md:rounded-l-[26px] pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-12">
            {/* Top Floating Navbar */}
            <TopNavbar onOpenCreate={() => setCreateModalOpen(true)} />

            {/* Page Children (Zero animação em E-mail e WhatsApp) */}
            <main className="flex-1 min-w-0 px-3 sm:px-6 lg:px-8 pb-8 md:pb-12 pt-2 max-w-[1600px] w-full mx-auto">
              {isRouteBlocked ? (
                <div className="bg-white border border-[#eef0f6] rounded-[24px] p-8 text-center max-w-md mx-auto my-12">
                  <h2 className="text-lg font-extrabold text-[#18181b]">Acesso restrito</h2>
                  <p className="text-xs text-[#64748b] mt-1.5 leading-relaxed">
                    Seu nível de permissão neste workspace não inclui acesso a este módulo.
                  </p>
                  <Link
                    href="/"
                    className="inline-flex items-center justify-center mt-5 px-5 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold transition-colors"
                  >
                    Voltar ao Dashboard
                  </Link>
                </div>
              ) : disableMotion ? (
                children
              ) : (
                <RouteTransition routeKey={pathname || "/"}>{children}</RouteTransition>
              )}
            </main>
          </div>
        </div>

        {/* Global Quick Create Modal */}
        <QuickCreateModal
          isOpen={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          onSelectAction={(actionId) => {
            console.log("Selected action:", actionId);
          }}
        />
      </div>
    </MotionRoot>
  );
};
