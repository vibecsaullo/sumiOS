import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canonicalizePhoneE164, normalizeOrgRole, ROLE_LABELS } from "@/lib/auth/rbac";
import { runWithWhatsAppInstance, sendMessage } from "@/lib/whatsapp/evolution-client";

interface SendInviteWhatsAppParams {
  organizationId: string;
  toPhone: string;
  organizationName: string;
  inviterName: string;
  role: string;
  inviteUrl: string;
}

export async function sendInviteWhatsApp({
  organizationId,
  toPhone,
  organizationName,
  inviterName,
  role,
  inviteUrl,
}: SendInviteWhatsAppParams): Promise<{ sent: boolean; reason?: string }> {
  const phoneDigits = canonicalizePhoneE164(toPhone);
  if (!phoneDigits) {
    return { sent: false, reason: "Telefone inválido" };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { sent: false, reason: "Supabase admin indisponível" };
  }

  // Verificar se o workspace possui WhatsApp conectado
  const { data: conn } = await admin
    .from("whatsapp_connections")
    .select("status, instance_name")
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (!conn || conn.status !== "connected" || !conn.instance_name) {
    return { sent: false, reason: "WhatsApp do workspace não está conectado" };
  }

  const roleLabel = ROLE_LABELS[normalizeOrgRole(role)];
  const text = [
    `Olá! *${inviterName}* convidou você para o workspace *${organizationName}* no SumiOS.`,
    `Nível de acesso: *${roleLabel}*`,
    ``,
    `Acesse o link para entrar:`,
    inviteUrl,
  ].join("\n");

  try {
    await runWithWhatsAppInstance(conn.instance_name, async () => {
      await sendMessage(phoneDigits, text);
    });
    return { sent: true };
  } catch (err: any) {
    return { sent: false, reason: err?.message || "Falha ao enviar via Evolution API" };
  }
}
