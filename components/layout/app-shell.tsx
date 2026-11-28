"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { SidebarDock } from "./sidebar-dock";
import { TopNavbar } from "./top-navbar";
import { QuickCreateModal } from "@/components/modals/quick-create-modal";
import { ActivationChecklist } from "@/components/onboarding/activation-checklist";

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
    <div className="relative min-h-screen bg-[#f8f9fc] text-[#18181b] font-sans antialiased overflow-x-hidden selection:bg-[#6c63ff]/20">
      {/* Floating Left Dock (Dark #1e1f26 rail contrast) */}
      <SidebarDock />

      {/* Main Content Area */}
      <div className="relative z-10 flex flex-col min-h-screen pl-0 md:pl-24 pb-24 md:pb-16">
        {/* Top Floating Navbar (Light Capsule) */}
        <TopNavbar onOpenCreate={() => setCreateModalOpen(true)} />

        {/* Page Children */}
        <main className="flex-1 px-3 sm:px-6 lg:px-8 pb-8 md:pb-16 pt-2 max-w-[1600px] w-full mx-auto animate-fade-in">
          {children}
        </main>
      </div>

      {/* Global Quick Create Modal */}
      <QuickCreateModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSelectAction={(actionId) => {
          console.log("Selected action:", actionId);
        }}
      />

      {/* Onboarding Aha! Moment Floating Checklist */}
      <ActivationChecklist />
    </div>
  );
};
