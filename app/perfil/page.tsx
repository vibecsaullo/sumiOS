"use client";

import React, { useState, useEffect, useRef } from "react";
import { Camera, Check, Lock, Save, Trash2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";

export default function EditarPerfilPage() {
  const { profile, refreshProfile } = useAuthProfile();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [studioName, setStudioName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [location, setLocation] = useState("");

  const [savingAccount, setSavingAccount] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || "");
      setEmail(profile.email || "");
      setStudioName(profile.studio_name || "");
      setRoleTitle(profile.role_title || "");
      setLocation(profile.location || "");
      setAvatarUrl(profile.avatar_url || null);
    }
  }, [profile]);

  const initials =
    (fullName.trim() || "Operador")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join("") || "O";

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAccountFeedback({
        type: "error",
        text: "Selecione uma imagem JPG ou PNG.",
      });
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setAccountFeedback({
        type: "error",
        text: "A imagem deve ter no máximo 2MB.",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      const dataUrl = reader.result;
      setAvatarUrl(dataUrl);

      if (profile?.id) {
        try {
          const supabase = createSupabaseBrowserClient();
          await supabase
            .from("profiles")
            .update({ avatar_url: dataUrl, updated_at: new Date().toISOString() })
            .eq("id", profile.id);
          await refreshProfile();
          setAccountFeedback({ type: "success", text: "Foto de perfil atualizada!" });
        } catch {
          setAccountFeedback({
            type: "error",
            text: "Erro ao salvar foto no banco.",
          });
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = async () => {
    setAvatarUrl(null);
    if (profile?.id) {
      try {
        const supabase = createSupabaseBrowserClient();
        await supabase
          .from("profiles")
          .update({ avatar_url: null, updated_at: new Date().toISOString() })
          .eq("id", profile.id);
        await refreshProfile();
        setAccountFeedback({ type: "success", text: "Foto removida." });
      } catch {}
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountFeedback(null);
    if (!profile?.id) return;

    setSavingAccount(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("profiles").upsert({
        id: profile.id,
        email: email || profile.email,
        full_name: fullName.trim() || "Operador",
        studio_name: studioName.trim(),
        role_title: roleTitle.trim(),
        location: location.trim(),
        avatar_url: avatarUrl,
        onboarding_done: profile.onboarding_done,
        updated_at: new Date().toISOString(),
      });

      if (error) {
        setAccountFeedback({
          type: "error",
          text: error.message || "Erro ao salvar alterações.",
        });
        return;
      }

      await supabase.auth.updateUser({
        data: { full_name: fullName.trim() || "Operador" },
      });

      await refreshProfile();
      setAccountFeedback({
        type: "success",
        text: "Dados da conta salvos com sucesso!",
      });
    } catch {
      setAccountFeedback({
        type: "error",
        text: "Não foi possível salvar suas alterações.",
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (newPassword.length < 8) {
      setPasswordFeedback({
        type: "error",
        text: "A senha deve ter pelo menos 8 caracteres.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: "error",
        text: "As senhas não coincidem.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setPasswordFeedback({
          type: "error",
          text: error.message || "Não foi possível atualizar a senha.",
        });
        return;
      }

      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        type: "success",
        text: "Senha atualizada com sucesso!",
      });
    } catch {
      setPasswordFeedback({
        type: "error",
        text: "Erro ao atualizar senha.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#18181b] tracking-tight">
          Editar perfil
        </h1>
        <p className="text-sm text-[#64748b] mt-1 font-medium">
          Gerencie sua foto, informações do estúdio e senha de acesso.
        </p>
      </div>

      {/* Card 1: Foto de perfil */}
      <section className="bg-white border border-[#eef0f6] rounded-[28px] p-6 sm:p-8 shadow-sm space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-[#18181b]">Foto de perfil</h2>
          <p className="text-xs text-[#64748b] mt-0.5 font-medium">
            Sua imagem no perfil e na barra lateral.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={fullName || "Perfil"}
              className="w-20 h-20 rounded-full object-cover border-2 border-[#eef0f6] shadow-sm"
            />
          ) : (
            <div className="w-20 h-20 rounded-full bg-[#d8f3e5] text-[#14532d] font-extrabold text-xl flex items-center justify-center border-2 border-[#eef0f6] shadow-sm">
              {initials}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-full border border-[#eef0f6] bg-[#f8f9fc] hover:bg-white hover:border-[#6c63ff]/40 text-xs font-bold text-[#18181b] flex items-center gap-2 transition-all cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#6c63ff]" />
                <span>Alterar foto</span>
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="px-3 py-2 rounded-full text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remover</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#94a3b8] font-medium">
              JPG ou PNG, até 2MB.
            </p>
          </div>
        </div>
      </section>

      {/* Card 2: Conta */}
      <form
        onSubmit={handleSaveAccount}
        className="bg-white border border-[#eef0f6] rounded-[28px] p-6 sm:p-8 shadow-sm space-y-6"
      >
        <div>
          <h2 className="text-lg font-extrabold text-[#18181b]">Conta</h2>
          <p className="text-xs text-[#64748b] mt-0.5 font-medium">
            Seus dados de acesso e assinatura do estúdio.
          </p>
        </div>

        {accountFeedback && (
          <div
            className={`px-4 py-3 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
              accountFeedback.type === "success"
                ? "bg-[#d8f3e5] text-[#14532d]"
                : "bg-red-50 text-red-600 border border-red-200"
            }`}
          >
            {accountFeedback.type === "success" ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{accountFeedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              Nome
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Seu nome completo"
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-3 text-sm text-[#18181b] outline-none transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              E-mail
            </label>
            <input
              type="email"
              value={email}
              disabled
              className="w-full bg-[#f4f5f9] border border-[#eef0f6] rounded-2xl px-4 py-3 text-sm text-[#64748b] outline-none cursor-not-allowed"
            />
            <p className="text-[11px] text-[#94a3b8] mt-1.5">
              Para alterar o e-mail, fale com o suporte.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              Nome do estúdio
            </label>
            <input
              type="text"
              value={studioName}
              onChange={(e) => setStudioName(e.target.value)}
              placeholder="Ex.: Aupe Design"
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-3 text-sm text-[#18181b] outline-none transition-colors"
            />
            <p className="text-[11px] text-[#94a3b8] mt-1.5">
              É ele que assina o que o seu cliente recebe. Vazio, vale o seu nome.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              Função
            </label>
            <input
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="Designer de produto"
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-3 text-sm text-[#18181b] outline-none transition-colors"
            />
            <p className="text-[11px] text-[#94a3b8] mt-1.5">
              Escreva do seu jeito, aparece embaixo do seu nome.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              Localização
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Cidade, UF"
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-3 text-sm text-[#18181b] outline-none transition-colors"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            variant="primary"
            disabled={savingAccount}
            icon={<Save className="w-4 h-4 text-white" />}
          >
            {savingAccount ? "Salvando..." : "Salvar alterações"}
          </Button>
        </div>
      </form>

      {/* Card 3: Senha */}
      <form
        onSubmit={handleUpdatePassword}
        className="bg-white border border-[#eef0f6] rounded-[28px] p-6 sm:p-8 shadow-sm space-y-5"
      >
        <div>
          <h2 className="text-lg font-extrabold text-[#18181b]">Senha</h2>
          <p className="text-xs text-[#64748b] mt-0.5 font-medium">
            Atualize sua senha de acesso ao SumiOS.
          </p>
        </div>

        {passwordFeedback && (
          <div
            className={`px-4 py-3 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
              passwordFeedback.type === "success"
                ? "bg-[#d8f3e5] text-[#14532d]"
                : "bg-red-50 text-red-600 border border-red-200"
            }`}
          >
            {passwordFeedback.type === "success" ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{passwordFeedback.text}</span>
          </div>
        )}

        <div className="max-w-md space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              Senha
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              minLength={8}
              required
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-3 text-sm text-[#18181b] outline-none transition-colors"
            />
            <p className="text-[11px] text-[#94a3b8] mt-1.5">
              Pelo menos 8 caracteres.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#18181b] mb-1.5">
              Confirme a senha
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              minLength={8}
              required
              className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-2xl px-4 py-3 text-sm text-[#18181b] outline-none transition-colors"
            />
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              disabled={savingPassword}
              className="w-full sm:w-auto min-w-[200px]"
              icon={<Lock className="w-4 h-4 text-white" />}
            >
              {savingPassword ? "Atualizando..." : "Confirmar"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
