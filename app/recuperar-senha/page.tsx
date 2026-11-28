"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Infinity as InfinityIcon, Mail, Lock, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function RecuperarSenhaPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isRecoverySession, setIsRecoverySession] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setIsRecoverySession(true);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/recuperar-senha`;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setSent(true);
    } catch {
      setErrorMsg("Não foi possível enviar o e-mail de recuperação.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword.length < 6) {
      setErrorMsg("A nova senha deve ter no mínimo 6 caracteres.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setUpdated(true);
      setTimeout(() => router.push("/"), 1500);
    } catch {
      setErrorMsg("Erro ao atualizar a senha.");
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
              {isRecoverySession ? "Definir nova senha" : "Recuperar senha"}
            </h1>
            <p className="text-xs text-[#64748b] mt-1 font-medium">
              {isRecoverySession
                ? "Escolha uma nova senha para acessar sua conta."
                : "Enviaremos um link de redefinição para o seu e-mail."}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-600 text-center">
            {errorMsg}
          </div>
        )}

        {updated ? (
          <div className="p-5 rounded-2xl bg-[#d8f3e5] text-[#14532d] text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 mx-auto" />
            <p className="text-sm font-extrabold">Senha atualizada com sucesso!</p>
            <p className="text-xs">Redirecionando para o painel...</p>
          </div>
        ) : isRecoverySession ? (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Nova Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none"
                />
              </div>
            </div>
            <Button
              type="submit"
              variant="primary"
              className="w-full justify-center py-3"
              disabled={loading}
            >
              {loading ? "Salvando..." : "Salvar nova senha"}
            </Button>
          </form>
        ) : sent ? (
          <div className="p-5 rounded-2xl bg-[#ece8fd] text-[#4c1d95] text-center space-y-2">
            <p className="text-sm font-extrabold">E-mail enviado!</p>
            <p className="text-xs leading-relaxed">
              Verifique sua caixa de entrada (e spam) para <strong>{email}</strong> e clique no link para criar uma nova senha.
            </p>
          </div>
        ) : (
          <form onSubmit={handleRequestReset} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                Seu E-mail cadastrado
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#94a3b8] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full pl-11 pr-5 py-3 text-sm text-[#18181b] outline-none"
                />
              </div>
            </div>
            <Button
              type="submit"
              variant="primary"
              className="w-full justify-center py-3"
              disabled={loading}
              icon={<ArrowRight className="w-4 h-4 text-white" />}
            >
              {loading ? "Enviando..." : "Enviar link de recuperação"}
            </Button>
          </form>
        )}

        <div className="pt-4 border-t border-[#eef0f6] text-center text-xs text-[#64748b]">
          Lembrou a senha?{" "}
          <Link href="/login" className="font-bold text-[#6c63ff] hover:underline">
            Voltar ao login
          </Link>
        </div>
      </div>
    </div>
  );
}
