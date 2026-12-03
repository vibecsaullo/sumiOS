import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Archivo, Caveat } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { TimerProvider } from "@/components/timer/timer-context";
import { AuthWorkspaceProvider } from "@/components/auth/auth-workspace-provider";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800", "900"],
  variable: "--font-archivo",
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
      className={`${plusJakartaSans.variable} ${archivo.variable} ${caveat.variable} dark`}
    >
      <body className="bg-canvas text-white min-h-dvh overflow-x-hidden antialiased selection:bg-[#7c5cfc]/30 selection:text-white">
        <AuthWorkspaceProvider>
          <ConfirmProvider>
            <TimerProvider>
              <AppShell>{children}</AppShell>
            </TimerProvider>
          </ConfirmProvider>
        </AuthWorkspaceProvider>
      </body>
    </html>
  );
}
