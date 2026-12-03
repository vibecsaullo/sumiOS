import { getActiveAccount } from "@/lib/email/store";
import { sendGmailMessage } from "@/lib/email/google";
import { sendMicrosoftGraphEmail } from "@/lib/email/microsoft";
import type { UserEmailConnection } from "@/lib/email/types";
import { ROLE_LABELS, normalizeOrgRole } from "@/lib/auth/rbac";

interface SendInviteEmailParams {
  toEmail: string;
  organizationName: string;
  inviterName: string;
  invitedByUserId: string;
  role: string;
  inviteUrl: string;
}

export async function sendInviteEmail({
  toEmail,
  organizationName,
  inviterName,
  invitedByUserId,
  role,
  inviteUrl,
}: SendInviteEmailParams): Promise<{ sent: boolean; provider?: string }> {
  const roleLabel = ROLE_LABELS[normalizeOrgRole(role)];
  const subject = `${inviterName} convidou você para o workspace ${organizationName} no SumiOS`;

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8f9fc; padding:32px 16px; color:#18181b;">
      <div style="max-width:520px; margin:0 auto; background:#ffffff; border:1px solid #eef0f6; border-radius:24px; padding:32px;">
        <p style="font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#6c63ff; margin:0 0 8px;">
          Convite de Workspace · SumiOS
        </p>
        <h1 style="font-size:22px; font-weight:800; margin:0 0 12px; color:#18181b;">
          Você foi convidado para ${organizationName}
        </h1>
        <p style="font-size:14px; line-height:1.6; color:#475569; margin:0 0 20px;">
          <strong>${inviterName}</strong> convidou você para colaborar no workspace
          <strong>${organizationName}</strong> com o nível de acesso
          <strong>${roleLabel}</strong>.
        </p>
        <a href="${inviteUrl}" style="display:inline-block; background:#6c63ff; color:#ffffff; text-decoration:none; font-weight:700; font-size:14px; padding:12px 24px; border-radius:999px;">
          Aceitar convite
        </a>
        <p style="font-size:12px; color:#94a3b8; margin:24px 0 0; line-height:1.5;">
          Se o botão não funcionar, copie e cole este link no navegador:<br />
          <a href="${inviteUrl}" style="color:#6c63ff; word-break:break-all;">${inviteUrl}</a>
        </p>
      </div>
    </div>
  `.trim();

  // 1. Tentar via Resend se configurado no ambiente
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const fromEmail = process.env.RESEND_FROM_EMAIL || "SumiOS <noreply@sumios.app>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject,
          html: htmlBody,
        }),
      });
      if (res.ok) {
        return { sent: true, provider: "resend" };
      }
    } catch {}
  }

  // 2. Fallback: conta de e-mail conectada pelo usuário no SumiOS (Google ou Microsoft)
  try {
    const activeAcc = await getActiveAccount(invitedByUserId);
    if (activeAcc) {
      const conn: UserEmailConnection = {
        id: activeAcc.id,
        userId: invitedByUserId,
        provider: activeAcc.provider,
        emailAddress: activeAcc.email,
        accessToken: activeAcc.tokens.accessToken,
        refreshToken: activeAcc.tokens.refreshToken,
        expiresAt: activeAcc.tokens.expiresAt,
        createdAt: activeAcc.createdAt || new Date().toISOString(),
      };
      if (activeAcc.provider === "google") {
        await sendGmailMessage(conn, {
          to: toEmail,
          subject,
          body: htmlBody,
        });
        return { sent: true, provider: "google" };
      }
      if (activeAcc.provider === "microsoft") {
        await sendMicrosoftGraphEmail(conn, {
          to: toEmail,
          subject,
          body: htmlBody,
        });
        return { sent: true, provider: "microsoft" };
      }
    }
  } catch {}

  return { sent: false };
}
