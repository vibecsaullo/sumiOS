"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Infinity as InfinityIcon, ArrowRight, Mail, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg(
          error.message.includes("Invalid login")
            ? "E-mail ou senha incorretos."
            : error.message
        );
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Erro ao conectar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#f8f9fc] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#eef0f6] rounded-[32px] p-7 sm:p-10 shadow-xl space-y-7 animate-scale-in">
        {/* Brand */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#1e1f26] text-white flex items-center justify-center shadow-md">
            <InfinityIcon className="w-6 h-6" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
              Entrar no Sumi<span className="text-[#6c63ff]">OS</span>
            </h1>
            <p className="text-xs text-[#64748b] mt-1 font-medium">
              Acesse seu estúdio, projetos, leads e canais conectados.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-600 text-center">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
              E-mail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                Senha
              </label>
              <Link
                href="/recuperar-senha"
                className="text-[11px] font-bold text-[#6c63ff] hover:underline"
              >
                Esqueci minha senha
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none transition-all"
              />
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            className="w-full justify-center py-3 mt-2"
            disabled={loading}
            icon={<ArrowRight className="w-4 h-4 text-white" />}
          >
            {loading ? "Entrando..." : "Entrar"}
          </Button>
        </form>

        <div className="pt-4 border-t border-[#eef0f6] text-center text-xs text-[#64748b]">
          Ainda não tem conta?{" "}
          <Link href="/cadastro" className="font-bold text-[#6c63ff] hover:underline">
            Criar conta gratuita
          </Link>
        </div>
      </div>
    </div>
  );
}
