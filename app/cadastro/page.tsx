"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Infinity as InfinityIcon, ArrowRight, Mail, Lock, User, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { canonicalizePhoneE164 } from "@/lib/auth/rbac";

export default function CadastroPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 6) {
      setErrorMsg("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    const phoneCanonical = canonicalizePhoneE164(phone);
    if (!phoneCanonical) {
      setErrorMsg("Informe um número de WhatsApp válido com DDD.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone_canonical: phoneCanonical,
          },
        },
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      if (data.session) {
        router.push("/onboarding");
        router.refresh();
      } else {
        setNeedsEmailConfirm(true);
      }
    } catch {
      setErrorMsg("Erro ao criar conta. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#f8f9fc] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#eef0f6] rounded-[32px] p-7 sm:p-10 shadow-xl space-y-7 animate-scale-in">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#1e1f26] text-white flex items-center justify-center shadow-md">
            <InfinityIcon className="w-6 h-6" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-[#18181b] tracking-tight">
              Criar conta no Sumi<span className="text-[#6c63ff]">OS</span>
            </h1>
            <p className="text-xs text-[#64748b] mt-1 font-medium">
              Seu espaço começa limpo e personalizado para você.
            </p>
          </div>
        </div>

        {needsEmailConfirm ? (
          <div className="p-5 rounded-2xl bg-[#d8f3e5] text-[#14532d] text-center space-y-2">
            <p className="text-sm font-extrabold">Confirme seu e-mail!</p>
            <p className="text-xs leading-relaxed">
              Enviamos um link de confirmação para <strong>{email}</strong>. Após confirmar, faça login para iniciar seu onboarding.
            </p>
            <Link
              href="/login"
              className="inline-block mt-2 px-5 py-2 rounded-full bg-[#14532d] text-white text-xs font-bold"
            >
              Ir para Login
            </Link>
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-600 text-center">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Seu Nome
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Como prefere ser chamado?"
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none transition-all"
                  />
                </div>
              </div>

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
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  WhatsApp (com DDD)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(66) 99999-9999"
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Senha (mín. 6 caracteres)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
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
                {loading ? "Criando conta..." : "Criar minha conta"}
              </Button>
            </form>
          </>
        )}

        <div className="pt-4 border-t border-[#eef0f6] text-center text-xs text-[#64748b]">
          Já tem uma conta?{" "}
          <Link href="/login" className="font-bold text-[#6c63ff] hover:underline">
            Fazer login
          </Link>
        </div>
      </div>
    </div>
  );
}
