"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  UserPlus,
  Check,
  Copy,
  Mail,
  MessageCircle,
  UserCheck,
  Shield,
} from "lucide-react";
import {
  INVITABLE_ROLES,
  MODULE_METADATA,
  ROLE_LABELS,
  getDefaultModulesForRole,
  type InviteRole,
  type ModuleKey,
  type ModulePermissions,
} from "@/lib/auth/rbac";

interface InviteMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInvited?: () => void;
}

interface LookupResult {
  found: boolean;
  alreadyMember?: boolean;
  user?: {
    id: string;
    fullName: string;
    email: string | null;
    phoneCanonical: string | null;
    avatarUrl: string | null;
  };
}

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({
  isOpen,
  onClose,
  onInvited,
}) => {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [channel, setChannel] = useState<"email" | "whatsapp" | "both">("email");
  const [role, setRole] = useState<InviteRole>("sales");
  const [modules, setModules] = useState<ModulePermissions>(() =>
    getDefaultModulesForRole("sales")
  );
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<{
    emailSent?: boolean;
    whatsappSent?: boolean;
    directAdded?: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const trimmedEmail = email.trim();
    const digits = phone.replace(/\D/g, "");
    if (!trimmedEmail.includes("@") && digits.length < 10) {
      setLookup(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLookingUp(true);
      try {
        const res = await fetch("/api/organizations/members/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, phone }),
        });
        if (res.ok) {
          const json = await res.json();
          setLookup(json);
        }
      } catch {}
      setLookingUp(false);
    }, 350);

    return () => clearTimeout(timer);
  }, [email, phone, isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  const resetAndClose = () => {
    if (sending) return;
    setEmail("");
    setPhone("");
    setChannel("email");
    setRole("sales");
    setModules(getDefaultModulesForRole("sales"));
    setLookup(null);
    setError(null);
    setInviteUrl(null);
    setDeliveryStatus(null);
    setCopied(false);
    onClose();
  };

  const handleRolePreset = (nextRole: InviteRole) => {
    setRole(nextRole);
    setModules(getDefaultModulesForRole(nextRole));
  };

  const toggleModule = (key: ModuleKey) => {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const submitInvite = async (directAddUserId?: string) => {
    const trimmedEmail = email.trim().toLowerCase();
    const digits = phone.replace(/\D/g, "");
    if (!directAddUserId && !trimmedEmail.includes("@") && digits.length < 10) {
      setError("Informe um e-mail ou WhatsApp válido.");
      return;
    }

    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/organizations/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail || lookup?.user?.email || "",
          phone: phone || lookup?.user?.phoneCanonical || "",
          channel,
          role,
          allowedModules: modules,
          directAddUserId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Erro ao adicionar membro.");
        setSending(false);
        return;
      }

      if (json.directAdded) {
        setDeliveryStatus({ directAdded: true });
        setInviteUrl("direct");
      } else {
        const url =
          json.inviteUrl ||
          (json.invite?.token
            ? `${window.location.origin}/convite/${json.invite.token}`
            : null);
        setInviteUrl(url);
        setDeliveryStatus({
          emailSent: Boolean(json.emailSent),
          whatsappSent: Boolean(json.whatsappSent),
        });
      }
      onInvited?.();
    } catch {
      setError("Erro de conexão ao enviar convite.");
    }
    setSending(false);
  };

  const handleCopy = async () => {
    if (!inviteUrl || inviteUrl === "direct") return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 overflow-y-auto select-none animate-fade-in">
      <div
        className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
        onClick={resetAndClose}
      />
      <div className="relative my-auto w-full max-w-xl max-h-[90dvh] overflow-y-auto no-scrollbar bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[28px] p-5 sm:p-7 shadow-2xl z-10 animate-scale-in text-[#18181b]">
        <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center">
              <UserPlus className="w-4 h-4" strokeWidth={2} />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#18181b] tracking-tight">
                Adicionar membro ao workspace
              </h3>
              <p className="text-xs text-[#64748b]">
                Convide por e-mail ou WhatsApp e defina exatamente o que ele pode acessar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {inviteUrl ? (
          <div className="pt-5 space-y-4">
            <div className="rounded-2xl bg-[#f1effe] border border-[#6c63ff]/20 p-4 space-y-1.5">
              <p className="text-xs font-extrabold text-[#4c1d95] flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                {deliveryStatus?.directAdded
                  ? "Membro adicionado diretamente ao workspace!"
                  : deliveryStatus?.whatsappSent && deliveryStatus?.emailSent
                  ? "Convite enviado por WhatsApp e E-mail!"
                  : deliveryStatus?.whatsappSent
                  ? "Convite enviado pelo WhatsApp!"
                  : deliveryStatus?.emailSent
                  ? "Convite enviado por E-mail!"
                  : "Convite gerado com sucesso!"}
              </p>
              {!deliveryStatus?.directAdded && (
                <p className="text-xs text-[#475569]">
                  Você também pode copiar e enviar o link direto de acesso:
                </p>
              )}
            </div>

            {inviteUrl !== "direct" && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  className="flex-1 bg-[#f8f9fc] border border-[#eef0f6] rounded-xl px-3 py-2 text-xs text-[#475569] outline-none select-all"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-4 py-2 rounded-full bg-[#18181b] hover:bg-[#6c63ff] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copiado" : "Copiar link"}</span>
                </button>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEmail("");
                  setPhone("");
                  setLookup(null);
                  setInviteUrl(null);
                  setDeliveryStatus(null);
                }}
                className="px-4 py-2 rounded-full text-xs font-bold text-[#6c63ff] hover:bg-[#f1effe] cursor-pointer"
              >
                Adicionar outro
              </button>
              <button
                type="button"
                onClick={resetAndClose}
                className="px-5 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold cursor-pointer"
              >
                Concluir
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitInvite();
            }}
            className="pt-5 space-y-4"
          >
            {/* E-mail e WhatsApp */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@empresa.com"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1">
                  WhatsApp (com DDD)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(66) 99999-9999"
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-xl px-3.5 py-2 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none"
                />
              </div>
            </div>

            {/* Reconhecimento de conta */}
            {lookingUp && (
              <p className="text-[11px] text-[#94a3b8]">Verificando conta existente...</p>
            )}
            {lookup?.found && lookup.user && (
              <div className="rounded-2xl bg-[#d8f3e5]/60 border border-[#16a34a]/25 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#16a34a] text-white flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#14532d] truncate">
                      Conta SumiOS encontrada: {lookup.user.fullName}
                    </p>
                    <p className="text-[11px] text-[#166534] truncate">
                      {lookup.alreadyMember
                        ? "Este usuário já pertence a este workspace."
                        : "Você pode adicionar diretamente ou enviar o link de convite."}
                    </p>
                  </div>
                </div>
                {!lookup.alreadyMember && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void submitInvite(lookup.user!.id)}
                    className="px-3.5 py-1.5 rounded-full bg-[#14532d] hover:bg-[#166534] text-white text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    Adicionar direto
                  </button>
                )}
              </div>
            )}

            {/* Canal de envio */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1.5">
                Enviar convite por
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "email" as const, label: "E-mail", icon: Mail },
                  { id: "whatsapp" as const, label: "WhatsApp", icon: MessageCircle },
                  { id: "both" as const, label: "Ambos", icon: UserPlus },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = channel === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChannel(opt.id)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        active
                          ? "bg-[#f1effe] border-[#6c63ff] text-[#6c63ff]"
                          : "bg-[#f8f9fc] border-[#eef0f6] text-[#64748b] hover:text-[#18181b]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Presets de cargo */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748b] mb-1.5">
                Preset de Cargo
              </label>
              <div className="grid grid-cols-3 gap-2">
                {INVITABLE_ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleRolePreset(r)}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      role === r
                        ? "bg-[#18181b] border-[#18181b] text-white"
                        : "bg-[#f8f9fc] border-[#eef0f6] text-[#475569] hover:border-[#d8dce8]"
                    }`}
                  >
                    {ROLE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>

            {/* Permissões Granulares por Módulo */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#6c63ff]" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">
                  Módulos Liberados (Permissões Granulares)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {MODULE_METADATA.filter(
                  (mod) => mod.key !== "team" || role === "admin"
                ).map((mod) => {
                  const enabled = Boolean(modules[mod.key]);
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => toggleModule(mod.key)}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        enabled
                          ? "bg-[#f1effe]/70 border-[#6c63ff]/35 text-[#18181b]"
                          : "bg-[#f8f9fc] border-[#eef0f6] text-[#94a3b8]"
                      }`}
                    >
                      <span className="text-xs font-bold truncate">{mod.label}</span>
                      <span
                        className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          enabled ? "bg-[#6c63ff] justify-end" : "bg-[#cbd5e1] justify-start"
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={sending}
                onClick={resetAndClose}
                className="px-4 py-2 rounded-full text-xs font-bold text-[#64748b] hover:bg-[#f4f5f9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sending || Boolean(lookup?.alreadyMember)}
                className="px-5 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {sending ? "Enviando..." : "Enviar convite"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
