import type { Metadata } from "next";
import { Plus_Jakarta_Sans, DM_Sans, Caveat } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { AuthWorkspaceProvider } from "@/components/auth/auth-workspace-provider";
import { PrivacyProvider } from "@/components/privacy/privacy-provider";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SumiOS - Sistema de Gestão Operacional Solo",
  description:
    "Sistema de gestão operacional para operador solo e estúdio autônomo, reproduzindo a estética Tifólio.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${caveat.variable} dark`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-canvas text-white min-h-dvh overflow-x-hidden antialiased selection:bg-[#7c5cfc]/30 selection:text-white">
        <AuthWorkspaceProvider>
          <PrivacyProvider>
            <ConfirmProvider>
              <AppShell>{children}</AppShell>
            </ConfirmProvider>
          </PrivacyProvider>
        </AuthWorkspaceProvider>
      </body>
    </html>
  );
}
