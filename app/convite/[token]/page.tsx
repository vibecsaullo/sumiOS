"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, CheckCircle2, AlertTriangle, Infinity as InfinityIcon, ArrowRight } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";

interface InviteInfo {
  valid: boolean;
  email?: string;
  role?: string;
  roleLabel?: string;
  organizationName?: string;
  inviterName?: string;
  error?: string;
}

export default function ConvitePage() {
  const params = useParams();
  const router = useRouter();
  const token = String(params?.token || "");
  const { profile, refreshProfile } = useAuthProfile();

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setInfo({ valid: false, error: "Token inválido." });
      setLoading(false);
      return;
    }
    fetch(`/api/organizations/invites/accept?token=${encodeURIComponent(token)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        setInfo(data);
        if (data?.email && !String(data.email).endsWith("@whatsapp.local")) {
          setSignupEmail(data.email);
          setLoginEmail(data.email);
        }
      })
      .catch(() => setInfo({ valid: false, error: "Erro ao validar convite." }))
      .finally(() => setLoading(false));
  }, [token]);

  const handleAcceptAuthenticated = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/organizations/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Não foi possível aceitar o convite.");
        setBusy(false);
        return;
      }
      await refreshProfile();
      router.push("/");
      router.refresh();
    } catch {
      setError("Erro de conexão ao aceitar convite.");
      setBusy(false);
    }
  };

  const handleAuthAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!info?.email) return;
    setBusy(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "login") {
        const emailToUse = loginEmail.trim().toLowerCase();
        if (!emailToUse || !emailToUse.includes("@")) {
          setError("Informe o e-mail da sua conta.");
          setBusy(false);
          return;
        }
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: emailToUse,
          password,
        });
        if (signInErr) {
          setError(signInErr.message || "E-mail ou senha incorretos.");
          setBusy(false);
          return;
        }
        const acceptRes = await fetch("/api/organizations/invites/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const acceptJson = await acceptRes.json().catch(() => ({}));
        if (!acceptRes.ok) {
          setError(acceptJson.error || "Erro ao aceitar convite.");
          setBusy(false);
          return;
        }
      } else {
        const targetEmail =
          signupEmail.trim().toLowerCase() || info.email;
        const acceptRes = await fetch("/api/organizations/invites/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            fullName,
            email: targetEmail,
            phone,
            password,
          }),
        });
        const acceptJson = await acceptRes.json().catch(() => ({}));
        if (!acceptRes.ok) {
          setError(acceptJson.error || "Erro ao criar conta.");
          setBusy(false);
          return;
        }
        await supabase.auth.signInWithPassword({
          email: targetEmail,
          password,
        });
      }

      await refreshProfile();
      router.push("/");
      router.refresh();
    } catch {
      setError("Erro ao processar acesso.");
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#f8f9fc] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#eef0f6] rounded-[28px] p-6 sm:p-8 shadow-xl space-y-6">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-[14px] bg-[#18181b] text-white flex items-center justify-center">
            <InfinityIcon className="w-5 h-5" strokeWidth={2.2} />
          </div>
          <span className="font-extrabold text-lg tracking-tight text-[#18181b]">
            Sumi<span className="text-[#6c63ff]">OS</span>
          </span>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs font-semibold text-[#64748b]">
            Validando convite...
          </div>
        ) : !info?.valid ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-sm font-extrabold text-red-900">Convite indisponível</h1>
                <p className="text-xs text-red-700 mt-1">
                  {info?.error || "Este link de convite é inválido ou já expirou."}
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="w-full py-2.5 rounded-full bg-[#18181b] text-white text-xs font-bold flex items-center justify-center"
            >
              Ir para o Login
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[#f1effe] border border-[#6c63ff]/20 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#6c63ff] text-xs font-extrabold uppercase tracking-wider">
                <Building2 className="w-4 h-4" />
                <span>Convite de Workspace</span>
              </div>
              <h1 className="text-xl font-extrabold text-[#18181b] tracking-tight">
                {info.organizationName}
              </h1>
              <p className="text-xs text-[#475569] leading-relaxed">
                <strong>{info.inviterName}</strong> convidou você (<strong>{info.email}</strong>)
                como <strong>{info.roleLabel}</strong>.
              </p>
            </div>

            {profile?.id ? (
              <div className="space-y-3">
                <p className="text-xs text-[#64748b]">
                  Você está conectado como <strong className="text-[#18181b]">{profile.email}</strong>.
                </p>
                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAcceptAuthenticated}
                  className="w-full py-3 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{busy ? "Entrando..." : "Aceitar convite e entrar"}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleAuthAndAccept} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-[#f4f5f9]">
                  <button
                    type="button"
                    onClick={() => setMode("signup")}
                    className={`py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                      mode === "signup"
                        ? "bg-white text-[#18181b] shadow-2xs"
                        : "text-[#64748b]"
                    }`}
                  >
                    Criar conta
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("login")}
                    className={`py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                      mode === "login"
                        ? "bg-white text-[#18181b] shadow-2xs"
                        : "text-[#64748b]"
                    }`}
                  >
                    Já tenho conta
                  </button>
                </div>

                {mode === "login" && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                      Seu e-mail
                    </label>
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="seu@email.com"
                      className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2.5 text-sm outline-none"
                    />
                  </div>
                )}

                {mode === "signup" && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                        Seu nome
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Como devemos chamar você"
                        className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2.5 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                        E-mail
                      </label>
                      <input
                        type="email"
                        required
                        value={signupEmail}
                        disabled={Boolean(info?.email && !String(info.email).endsWith("@whatsapp.local"))}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="seu@email.com"
                        className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] disabled:opacity-70 rounded-xl px-3.5 py-2.5 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                        WhatsApp (com DDD)
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(66) 99999-9999"
                        className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2.5 text-sm outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                    {mode === "signup" ? "Crie uma senha (mín. 6 caracteres)" : "Sua senha"}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2.5 text-sm outline-none"
                  />
                </div>

                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>
                    {busy
                      ? "Processando..."
                      : mode === "signup"
                      ? "Criar conta e entrar no workspace"
                      : "Entrar e aceitar convite"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
