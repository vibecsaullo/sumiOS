"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { SidebarDock } from "./sidebar-dock";
import { TopNavbar } from "./top-navbar";
import { QuickCreateModal } from "@/components/modals/quick-create-modal";

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const pathname = usePathname();

  if (
    pathname?.startsWith("/whatsapp") ||
    pathname?.startsWith("/fluxograma") ||
    pathname?.startsWith("/login") ||
    pathname?.startsWith("/cadastro") ||
    pathname?.startsWith("/recuperar-senha") ||
    pathname?.startsWith("/onboarding")
  ) {
    return (
      <div className="min-h-dvh w-full bg-[#f8f9fc] text-[#18181b] font-sans antialiased overflow-hidden selection:bg-[#6c63ff]/20">
        {children}
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh bg-[#f8f9fc] md:bg-[#5b4bff] text-[#18181b] font-sans antialiased overflow-x-hidden selection:bg-[#5b4bff]/20">
      {/* Full-Height Saturated Purple Left Rail */}
      <SidebarDock />

      {/* Main Content Area with Rounded Inner Cutout */}
      <div className="relative flex flex-col min-h-dvh min-w-0 pl-0 md:pl-[64px]">
        <div className="flex-1 flex flex-col min-h-dvh min-w-0 bg-[#f8f9fc] md:rounded-l-[26px] pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-12">
          {/* Top Floating Navbar */}
          <TopNavbar onOpenCreate={() => setCreateModalOpen(true)} />

          {/* Page Children */}
          <main className="flex-1 min-w-0 px-3 sm:px-6 lg:px-8 pb-8 md:pb-12 pt-2 max-w-[1600px] w-full mx-auto">
            {children}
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
  );
};
