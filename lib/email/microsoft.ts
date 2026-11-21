import { ConfidentialClientApplication, Configuration } from "@azure/msal-node";
import { Client } from "@microsoft/microsoft-graph-client";
import {
  UserEmailConnection,
  EmailMessage,
  SendEmailRequest,
  EmailAttachment,
  EmailFolder,
} from "./types";
import { updateConnectionTokens } from "./store";

const MSAL_SCOPES = [
  "Mail.Read",
  "Mail.Send",
  "offline_access",
  "User.Read",
];

export function getMsalClient() {
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;
  const tenantId = process.env.AZURE_TENANT_ID || "common";

  if (!clientId || !clientSecret) {
    return null;
  }

  const msalConfig: Configuration = {
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      clientSecret,
    },
  };

  return new ConfidentialClientApplication(msalConfig);
}

export async function generateMicrosoftAuthUrl(
  state?: string,
  prompt: "consent" | "select_account" = "select_account"
): Promise<string | null> {
  const msal = getMsalClient();
  if (!msal) return null;

  const redirectUri =
    process.env.AZURE_REDIRECT_URI || "http://localhost:3000/api/auth/email/callback";

  return await msal.getAuthCodeUrl({
    scopes: MSAL_SCOPES,
    redirectUri,
    prompt,
    state: state || "microsoft",
  });
}

export async function exchangeMicrosoftCodeForTokens(code: string) {
  const msal = getMsalClient();
  if (!msal) {
    throw new Error("Credenciais do Azure MSAL não configuradas no ambiente.");
  }

  const redirectUri =
    process.env.AZURE_REDIRECT_URI || "http://localhost:3000/api/auth/email/callback";

  const tokenResponse = await msal.acquireTokenByCode({
    code,
    scopes: MSAL_SCOPES,
    redirectUri,
  });

  if (!tokenResponse) {
    throw new Error("Falha ao obter tokens da Microsoft.");
  }

  const emailAddress =
    tokenResponse.account?.username || "usuario@outlook.com";
  const name = tokenResponse.account?.name || undefined;
  const expiresAt = tokenResponse.expiresOn
    ? new Date(tokenResponse.expiresOn).getTime()
    : Date.now() + 3600 * 1000;

  return {
    accessToken: tokenResponse.accessToken,
    refreshToken: "",
    expiresAt,
    emailAddress,
    name,
  };
}

export async function getAuthenticatedGraphClient(conn: UserEmailConnection) {
  let activeToken = conn.accessToken;

  return Client.init({
    authProvider: (done) => {
      done(null, activeToken);
    },
  });
}

export async function fetchMicrosoftInboxMessages(
  conn: UserEmailConnection,
  maxResults = 20,
  folder: EmailFolder = "inbox"
): Promise<EmailMessage[]> {
  const graph = await getAuthenticatedGraphClient(conn);

  let folderEndpoint = "/me/mailFolders/inbox/messages";
  if (folder === "sent") folderEndpoint = "/me/mailFolders/sentitems/messages";
  else if (folder === "spam") folderEndpoint = "/me/mailFolders/junkemail/messages";
  else if (folder === "trash") folderEndpoint = "/me/mailFolders/deleteditems/messages";
  else if (folder === "archived") folderEndpoint = "/me/mailFolders/archive/messages";

  const res = await graph
    .api(folderEndpoint)
    .top(maxResults)
    .select("id,conversationId,from,toRecipients,subject,bodyPreview,body,receivedDateTime,isRead,hasAttachments")
    .expand("attachments($select=id,name,contentType,size)")
    .get();

  const rawMessages = res.value || [];

  return rawMessages.map((m: any) => {
    const attachments: EmailAttachment[] = (m.attachments || []).map((att: any) => {
      const sizeBytes = att.size || 0;
      const sizeStr =
        sizeBytes > 1024 * 1024
          ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.round(sizeBytes / 1024)} KB`;

      return {
        id: att.id,
        filename: att.name || "anexo",
        mimeType: att.contentType || "application/octet-stream",
        size: sizeStr,
      };
    });

    return {
      id: m.id,
      threadId: m.conversationId,
      from: `${m.from?.emailAddress?.name || ""} <${m.from?.emailAddress?.address || ""}>`.trim(),
      to: conn.emailAddress,
      subject: m.subject || "(Sem assunto)",
      snippet: m.bodyPreview || "",
      body: m.body?.content || m.bodyPreview || "",
      date: m.receivedDateTime
        ? new Date(m.receivedDateTime).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : "Hoje",
      isRead: !!m.isRead,
      folder,
      provider: "microsoft" as const,
      attachments: attachments.length > 0 ? attachments : undefined,
    };
  });
}

export async function sendMicrosoftGraphEmail(
  conn: UserEmailConnection,
  request: SendEmailRequest
): Promise<{ success: boolean; messageId: string }> {
  const graph = await getAuthenticatedGraphClient(conn);

  const messagePayload: any = {
    subject: request.subject,
    body: {
      contentType: "Text",
      content: request.body,
    },
    toRecipients: [
      {
        emailAddress: {
          address: request.to,
        },
      },
    ],
  };

  if (request.attachments && request.attachments.length > 0) {
    messagePayload.attachments = request.attachments.map((att) => ({
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: att.filename,
      contentType: att.mimeType,
      contentBytes: att.content,
    }));
  }

  await graph.api("/me/sendMail").post({
    message: messagePayload,
    saveToSentItems: true,
  });

  return {
    success: true,
    messageId: `ms-${Date.now()}`,
  };
}
