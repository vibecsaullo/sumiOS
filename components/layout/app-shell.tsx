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

  if (pathname?.startsWith("/whatsapp")) {
    return (
      <div className="min-h-dvh w-full bg-[#f8f9fc] text-[#18181b] font-sans antialiased overflow-hidden selection:bg-[#6c63ff]/20">
        {children}
      </div>
    );
  }

  const isHome = pathname === "/";

  if (isHome) {
    return (
      <div className="relative min-h-screen bg-canvas text-white font-sans antialiased overflow-x-hidden selection:bg-[#7c5cfc]/30">
        {/* Background Ambient Glows (Home Only) */}
        <div
          className="pointer-events-none fixed top-[-20%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#7c5cfc]/[0.03] blur-[140px] z-0"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none fixed bottom-[-20%] right-[-10%] w-[600px] h-[600px] rounded-full bg-[#38bdf8]/[0.02] blur-[160px] z-0"
          aria-hidden="true"
        />

        {/* Floating Left Dock */}
        <SidebarDock />

        {/* Main Content Area */}
        <div className="relative z-10 flex flex-col min-h-screen pl-0 md:pl-24 pb-24 md:pb-16">
          {/* Top Floating Navbar */}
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
      </div>
    );
  }

  // Light Mode SumiOS Design System (All tabs except `/` and `/whatsapp`)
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
    </div>
  );
};
