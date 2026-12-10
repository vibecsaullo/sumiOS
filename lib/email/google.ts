import { google, gmail_v1 } from "googleapis";
import {
  UserEmailConnection,
  EmailMessage,
  SendEmailRequest,
  EmailAttachment,
  EmailFolder,
  EmailActionType,
} from "./types";
import { updateAccountTokens } from "./store";

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
];

export function getGoogleOAuth2Client(overrideRedirectUri?: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    overrideRedirectUri ||
    process.env.GOOGLE_REDIRECT_URI ||
    "http://localhost:3000/api/auth/email/callback";

  if (!clientId || !clientSecret) {
    return null;
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function generateGoogleAuthUrl(
  state?: string,
  prompt: "consent" | "select_account consent" = "select_account consent",
  overrideRedirectUri?: string
): string | null {
  const oauth2Client = getGoogleOAuth2Client(overrideRedirectUri);
  if (!oauth2Client) return null;

  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: prompt || "consent",
    scope: GMAIL_SCOPES,
    state: state || "google",
  });
}

export async function exchangeGoogleCodeForTokens(
  code: string,
  overrideRedirectUri?: string
) {
  const oauth2Client = getGoogleOAuth2Client(overrideRedirectUri);
  if (!oauth2Client) {
    throw new Error("Credenciais do Google OAuth2 não configuradas no ambiente.");
  }

  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
  const userInfo = await oauth2.userinfo.get();
  const emailAddress = userInfo.data.email || "usuario@gmail.com";
  const name = userInfo.data.name || undefined;
  const avatar = userInfo.data.picture || undefined;

  return {
    accessToken: tokens.access_token || "",
    refreshToken: tokens.refresh_token || "",
    expiresAt: tokens.expiry_date || Date.now() + 3600 * 1000,
    emailAddress,
    name,
    avatar,
  };
}

function formatEmailDate(dateHeader: string): string {
  if (!dateHeader) return "Hoje";
  const date = new Date(dateHeader);
  if (isNaN(date.getTime())) return "Hoje";

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400 * 1000;
  const msgTime = date.getTime();

  if (msgTime >= todayStart) {
    return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }
  if (msgTime >= yesterdayStart) {
    return `Ontem às ${date.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  }
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

async function forceRefreshToken(
  oauth2Client: any,
  conn: UserEmailConnection
): Promise<void> {
  if (!conn.refreshToken) return;
  const refreshed = await oauth2Client.refreshAccessToken();
  const newTokens = refreshed.credentials;
  if (newTokens.access_token) {
    conn.accessToken = newTokens.access_token;
    conn.expiresAt = newTokens.expiry_date || Date.now() + 3600 * 1000;
    if (newTokens.refresh_token) {
      conn.refreshToken = newTokens.refresh_token;
    }
    oauth2Client.setCredentials({
      access_token: conn.accessToken,
      refresh_token: conn.refreshToken,
      expiry_date: conn.expiresAt,
    });
    await updateAccountTokens(
      conn.emailAddress || conn.id,
      conn.accessToken,
      conn.expiresAt,
      conn.userId,
      newTokens.refresh_token || undefined
    );
  }
}

export function isGmailAuthError(err: any): boolean {
  const status = err?.code || err?.status || err?.response?.status;
  const msg = String(err?.message || err?.response?.data?.error || "").toLowerCase();
  return (
    status === 401 ||
    msg.includes("invalid_grant") ||
    msg.includes("invalid_token") ||
    msg.includes("token has been expired or revoked") ||
    msg.includes("invalid credentials") ||
    msg.includes("unauthorized")
  );
}

export async function getAuthenticatedGmailClient(conn: UserEmailConnection) {
  const oauth2Client = getGoogleOAuth2Client();
  if (!oauth2Client) {
    throw new Error("Google OAuth Client ID / Secret não configurados.");
  }

  oauth2Client.setCredentials({
    access_token: conn.accessToken,
    refresh_token: conn.refreshToken,
    expiry_date: conn.expiresAt,
  });

  // Persistir automaticamente sempre que o googleapis renovar tokens internamente
  oauth2Client.on("tokens", (tokens) => {
    if (tokens.access_token) {
      conn.accessToken = tokens.access_token;
      conn.expiresAt = tokens.expiry_date || Date.now() + 3600 * 1000;
      updateAccountTokens(
        conn.emailAddress || conn.id,
        conn.accessToken,
        conn.expiresAt,
        conn.userId,
        tokens.refresh_token || undefined
      ).catch((err) => {
        console.error("Erro ao persistir token renovado do Google:", err);
      });
    }
  });

  // Renovar proativamente se faltar menos de 5 minutos para expirar
  if (Date.now() >= (conn.expiresAt || 0) - 5 * 60 * 1000 && conn.refreshToken) {
    try {
      await forceRefreshToken(oauth2Client, conn);
    } catch (err) {
      console.error("Erro ao renovar token do Google proativamente:", err);
      if (isGmailAuthError(err)) {
        throw err;
      }
    }
  }

  return {
    gmail: google.gmail({ version: "v1", auth: oauth2Client }),
    oauth2Client,
  };
}

async function withGmailAutoRefresh<T>(
  conn: UserEmailConnection,
  operation: (gmail: gmail_v1.Gmail) => Promise<T>
): Promise<T> {
  const { gmail, oauth2Client } = await getAuthenticatedGmailClient(conn);
  try {
    return await operation(gmail);
  } catch (err: any) {
    const status = err?.code || err?.status || err?.response?.status;
    const msg = String(err?.message || "");
    const isAuthError =
      status === 401 ||
      msg.includes("Invalid Credentials") ||
      msg.includes("invalid_grant") ||
      msg.includes("Login Required");

    if (isAuthError && conn.refreshToken) {
      await forceRefreshToken(oauth2Client, conn);
      const refreshedGmail = google.gmail({ version: "v1", auth: oauth2Client });
      return await operation(refreshedGmail);
    }
    throw err;
  }
}

export async function fetchGoogleInboxMessages(
  conn: UserEmailConnection,
  maxResults = 25,
  folder: EmailFolder = "inbox",
  pageToken?: string
): Promise<{ messages: EmailMessage[]; nextPageToken?: string }> {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    let q = "in:inbox";
    if (folder === "sent") q = "in:sent";
    else if (folder === "spam") q = "in:spam";
    else if (folder === "trash") q = "in:trash";
    else if (folder === "archived") q = "-in:inbox -in:spam -in:trash -in:draft";
    else if (folder === "unread") q = "in:inbox is:unread";
    else if (folder === "starred") q = "is:starred";
    else if (folder === "drafts") q = "in:drafts";
    else if (folder === "all") q = "-in:spam -in:trash";
    else if (typeof folder === "string" && folder.startsWith("label:")) {
      const lbl = folder.slice(6).replace(/"/g, "");
      q = `label:"${lbl}"`;
    }

    const res = await gmail.users.messages.list({
      userId: "me",
      maxResults,
      q,
      pageToken: pageToken || undefined,
    });

    const messageList = res.data.messages || [];
    const nextPageToken = res.data.nextPageToken || undefined;

    const items = messageList.slice(0, maxResults);
    const fullMessages: EmailMessage[] = [];

    // Buscar apenas metadata em lotes de 8 em paralelo (5x a 10x mais rápido que format: "full")
    for (let i = 0; i < items.length; i += 8) {
      const batch = items.slice(i, i + 8);
      const batchResults = await Promise.all(
        batch.map(async (m) => {
          if (!m.id) return null;
          try {
            const detail = await gmail.users.messages.get({
              userId: "me",
              id: m.id,
              format: "metadata",
              metadataHeaders: [
                "Subject",
                "From",
                "To",
                "Cc",
                "Date",
                "Message-ID",
                "In-Reply-To",
                "References",
                "List-Unsubscribe",
              ],
            });

            const headers = detail.data.payload?.headers || [];
            const getHeader = (name: string) =>
              headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || "";

            const subject = getHeader("Subject") || "(Sem assunto)";
            const from = getHeader("From") || "Desconhecido";
            const to = getHeader("To") || conn.emailAddress;
            const cc = getHeader("Cc") || undefined;
            const dateHeader = getHeader("Date");
            const rfcMessageId = getHeader("Message-ID") || undefined;
            const inReplyTo = getHeader("In-Reply-To") || undefined;
            const referencesHeader = getHeader("References") || undefined;
            const unsubRaw = getHeader("List-Unsubscribe");
            const unsubMatch = unsubRaw.match(/<(https?:\/\/[^>]+)>/i);
            const listUnsubscribeUrl = unsubMatch ? unsubMatch[1] : undefined;
            const snippet = detail.data.snippet || "";
            const labelIds = detail.data.labelIds || [];
            const isRead = !labelIds.includes("UNREAD");
            const isStarred = labelIds.includes("STARRED");

            const emailMsg: EmailMessage = {
              id: m.id,
              threadId: m.threadId || undefined,
              rfcMessageId,
              inReplyTo,
              referencesHeader,
              listUnsubscribeUrl,
              from,
              to,
              cc,
              subject,
              snippet,
              body: snippet,
              bodyLoaded: false,
              date: formatEmailDate(dateHeader),
              sentAtIso: dateHeader ? new Date(dateHeader).toISOString() : undefined,
              isRead,
              isStarred,
              labels: labelIds,
              folder,
              provider: "google",
            };
            return emailMsg;
          } catch {
            return null;
          }
        })
      );

      for (const item of batchResults) {
        if (item) fullMessages.push(item);
      }
    }

    return { messages: fullMessages, nextPageToken };
  });
}

export async function fetchGoogleSingleMessage(
  conn: UserEmailConnection,
  messageId: string
): Promise<{
  body: string;
  bodyHtml?: string;
  attachments?: EmailAttachment[];
  bodyLoaded: true;
}> {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    const detail = await gmail.users.messages.get({
      userId: "me",
      id: messageId,
      format: "full",
    });

    const payload = detail.data.payload;
    const snippet = detail.data.snippet || "";
    let plainBody = "";
    let htmlBody = "";
    const attachments: EmailAttachment[] = [];

    const decodeB64 = (data: string) =>
      Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");

    const processPart = (part: any) => {
      if (!part) return;
      if (part.filename && part.filename.length > 0) {
        const sizeBytes = part.body?.size || 0;
        const sizeStr =
          sizeBytes > 1024 * 1024
            ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;

        attachments.push({
          id: part.body?.attachmentId || `att-${Date.now()}-${Math.random()}`,
          filename: part.filename,
          mimeType: part.mimeType || "application/octet-stream",
          size: sizeStr,
        });
      }

      if (part.mimeType === "text/plain" && part.body?.data && !plainBody) {
        plainBody = decodeB64(part.body.data);
      } else if (part.mimeType === "text/html" && part.body?.data && !htmlBody) {
        htmlBody = decodeB64(part.body.data);
      }

      if (part.parts && Array.isArray(part.parts)) {
        part.parts.forEach(processPart);
      }
    };

    if (payload) {
      if (payload.parts && payload.parts.length > 0) {
        payload.parts.forEach(processPart);
      } else if (payload.body?.data) {
        const decoded = decodeB64(payload.body.data);
        if (payload.mimeType === "text/html") {
          htmlBody = decoded;
        } else {
          plainBody = decoded;
        }
      }
    }

    const fallbackPlainFromHtml = htmlBody
      ? htmlBody
          .replace(/<style[\s\S]*?<\/style>/gi, "")
          .replace(/<script[\s\S]*?<\/script>/gi, "")
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<\/p>/gi, "\n\n")
          .replace(/<[^>]+>/g, "")
          .replace(/&nbsp;/g, " ")
          .trim()
      : "";

    return {
      body: plainBody || fallbackPlainFromHtml || snippet,
      bodyHtml: htmlBody || undefined,
      attachments: attachments.length > 0 ? attachments : undefined,
      bodyLoaded: true,
    };
  });
}

export async function modifyGoogleMessageAction(
  conn: UserEmailConnection,
  messageId: string,
  action: EmailActionType,
  payload?: { starred?: boolean; labelId?: string }
): Promise<{ success: boolean }> {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    switch (action) {
      case "archive":
      case "snooze":
        await gmail.users.messages.modify({
          userId: "me",
          id: messageId,
          requestBody: { removeLabelIds: ["INBOX"] },
        });
        break;
      case "unarchive":
      case "unsnooze":
      case "restore":
      case "notSpam":
        await gmail.users.messages.modify({
          userId: "me",
          id: messageId,
          requestBody: { addLabelIds: ["INBOX"], removeLabelIds: ["TRASH", "SPAM"] },
        });
        break;
      case "trash":
        await gmail.users.messages.trash({
          userId: "me",
          id: messageId,
        });
        break;
      case "deleteForever":
        await gmail.users.messages.delete({
          userId: "me",
          id: messageId,
        });
        break;
      case "spam":
      case "blockSender":
        await gmail.users.messages.modify({
          userId: "me",
          id: messageId,
          requestBody: { addLabelIds: ["SPAM"], removeLabelIds: ["INBOX"] },
        });
        break;
      case "markRead":
        await gmail.users.messages.modify({
          userId: "me",
          id: messageId,
          requestBody: { removeLabelIds: ["UNREAD"] },
        });
        break;
      case "markUnread":
        await gmail.users.messages.modify({
          userId: "me",
          id: messageId,
          requestBody: { addLabelIds: ["UNREAD"] },
        });
        break;
      case "toggleStar":
        await gmail.users.messages.modify({
          userId: "me",
          id: messageId,
          requestBody: payload?.starred
            ? { addLabelIds: ["STARRED"] }
            : { removeLabelIds: ["STARRED"] },
        });
        break;
      case "applyLabel":
        if (payload?.labelId) {
          await gmail.users.messages.modify({
            userId: "me",
            id: messageId,
            requestBody: { addLabelIds: [payload.labelId] },
          });
        }
        break;
      case "removeLabel":
        if (payload?.labelId) {
          await gmail.users.messages.modify({
            userId: "me",
            id: messageId,
            requestBody: { removeLabelIds: [payload.labelId] },
          });
        }
        break;
    }
    return { success: true };
  });
}

export async function batchModifyGoogleMessages(
  conn: UserEmailConnection,
  messageIds: string[],
  action: EmailActionType,
  payload?: { starred?: boolean; labelId?: string }
): Promise<{ success: boolean }> {
  if (messageIds.length === 0) return { success: true };
  return await withGmailAutoRefresh(conn, async (gmail) => {
    if (action === "trash" || action === "deleteForever") {
      await Promise.all(
        messageIds.map((id) =>
          action === "trash"
            ? gmail.users.messages.trash({ userId: "me", id })
            : gmail.users.messages.delete({ userId: "me", id })
        )
      );
      return { success: true };
    }

    let addLabelIds: string[] = [];
    let removeLabelIds: string[] = [];
    if (action === "archive" || action === "snooze") removeLabelIds = ["INBOX"];
    else if (action === "unarchive" || action === "unsnooze" || action === "restore" || action === "notSpam") {
      addLabelIds = ["INBOX"];
      removeLabelIds = ["TRASH", "SPAM"];
    } else if (action === "spam" || action === "blockSender") {
      addLabelIds = ["SPAM"];
      removeLabelIds = ["INBOX"];
    } else if (action === "markRead") removeLabelIds = ["UNREAD"];
    else if (action === "markUnread") addLabelIds = ["UNREAD"];
    else if (action === "toggleStar") {
      if (payload?.starred) addLabelIds = ["STARRED"];
      else removeLabelIds = ["STARRED"];
    } else if (action === "applyLabel" && payload?.labelId) {
      addLabelIds = [payload.labelId];
    } else if (action === "removeLabel" && payload?.labelId) {
      removeLabelIds = [payload.labelId];
    }

    if (addLabelIds.length > 0 || removeLabelIds.length > 0) {
      await gmail.users.messages.batchModify({
        userId: "me",
        requestBody: { ids: messageIds, addLabelIds, removeLabelIds },
      });
    }
    return { success: true };
  });
}

export async function listGmailLabels(conn: UserEmailConnection) {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    const res = await gmail.users.labels.list({ userId: "me" });
    return (res.data.labels || [])
      .filter((l) => l.id && l.name && l.type === "user")
      .map((l) => ({
        id: l.id!,
        externalLabelId: l.id!,
        name: l.name!,
        color: l.color?.backgroundColor || "#6c63ff",
        type: "user" as const,
      }));
  });
}

export async function createGmailLabel(conn: UserEmailConnection, name: string) {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    const res = await gmail.users.labels.create({
      userId: "me",
      requestBody: {
        name,
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      },
    });
    return {
      id: res.data.id || `lbl-${Date.now()}`,
      externalLabelId: res.data.id || `lbl-${Date.now()}`,
      name: res.data.name || name,
      color: res.data.color?.backgroundColor || "#6c63ff",
      type: "user" as const,
    };
  });
}

export async function updateGmailLabel(
  conn: UserEmailConnection,
  labelId: string,
  name: string
) {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    await gmail.users.labels.patch({
      userId: "me",
      id: labelId,
      requestBody: { name },
    });
    return { success: true };
  });
}

export async function deleteGmailLabel(conn: UserEmailConnection, labelId: string) {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    await gmail.users.labels.delete({ userId: "me", id: labelId });
    return { success: true };
  });
}

function buildEncodedRawMessage(fromEmail: string, request: SendEmailRequest): string {
  let rawMessage = "";
  const headerLines = [
    `From: ${fromEmail}`,
    ...(request.to ? [`To: ${request.to}`] : []),
    ...(request.cc ? [`Cc: ${request.cc}`] : []),
    ...(request.bcc ? [`Bcc: ${request.bcc}`] : []),
    `Subject: =?utf-8?B?${Buffer.from(request.subject || "").toString("base64")}?=`,
    ...(request.inReplyTo ? [`In-Reply-To: ${request.inReplyTo}`] : []),
    ...(request.referencesHeader ? [`References: ${request.referencesHeader}`] : []),
    `MIME-Version: 1.0`,
  ];

  if (!request.attachments || request.attachments.length === 0) {
    rawMessage = [
      ...headerLines,
      `Content-Type: ${request.bodyHtml ? "text/html" : "text/plain"}; charset=utf-8`,
      "",
      request.bodyHtml || request.body || "",
    ].join("\r\n");
  } else {
    const boundary = `boundary_${Date.now()}`;
    const lines: string[] = [
      ...headerLines,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      `Content-Type: ${request.bodyHtml ? "text/html" : "text/plain"}; charset=utf-8`,
      "",
      request.bodyHtml || request.body || "",
    ];

    for (const att of request.attachments) {
      lines.push(
        `--${boundary}`,
        `Content-Type: ${att.mimeType}; name="${att.filename}"`,
        `Content-Disposition: attachment; filename="${att.filename}"`,
        `Content-Transfer-Encoding: base64`,
        "",
        att.content
      );
    }

    lines.push(`--${boundary}--`);
    rawMessage = lines.join("\r\n");
  }

  return Buffer.from(rawMessage)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function sendGmailMessage(
  conn: UserEmailConnection,
  request: SendEmailRequest
): Promise<{ success: boolean; messageId: string }> {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    const encoded = buildEncodedRawMessage(conn.emailAddress, request);

    const res = await gmail.users.messages.send({
      userId: "me",
      requestBody: {
        raw: encoded,
        ...(request.threadId ? { threadId: request.threadId } : {}),
      },
    });

    return {
      success: true,
      messageId: res.data.id || `msg-${Date.now()}`,
    };
  });
}

export async function upsertGmailDraft(
  conn: UserEmailConnection,
  request: SendEmailRequest,
  draftId?: string
): Promise<{ draftId: string }> {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    const encoded = buildEncodedRawMessage(conn.emailAddress, request);
    if (draftId) {
      try {
        const res = await gmail.users.drafts.update({
          userId: "me",
          id: draftId,
          requestBody: {
            message: {
              raw: encoded,
              ...(request.threadId ? { threadId: request.threadId } : {}),
            },
          },
        });
        return { draftId: res.data.id || draftId };
      } catch {}
    }

    const created = await gmail.users.drafts.create({
      userId: "me",
      requestBody: {
        message: {
          raw: encoded,
          ...(request.threadId ? { threadId: request.threadId } : {}),
        },
      },
    });
    return { draftId: created.data.id || `draft-${Date.now()}` };
  });
}

export async function deleteGmailDraft(
  conn: UserEmailConnection,
  draftId: string
): Promise<void> {
  await withGmailAutoRefresh(conn, async (gmail) => {
    await gmail.users.drafts.delete({ userId: "me", id: draftId });
  });
}

export async function syncGoogleHistoryDelta(
  conn: UserEmailConnection,
  startHistoryId?: string | null
): Promise<{
  latestHistoryId: string | null;
  changedMessageIds: string[];
  historyExpired: boolean;
}> {
  return await withGmailAutoRefresh(conn, async (gmail) => {
    if (!startHistoryId) {
      const profile = await gmail.users.getProfile({ userId: "me" });
      return {
        latestHistoryId: profile.data.historyId || null,
        changedMessageIds: [],
        historyExpired: false,
      };
    }

    try {
      const res = await gmail.users.history.list({
        userId: "me",
        startHistoryId,
        historyTypes: ["messageAdded", "labelAdded", "labelRemoved"],
      });
      const changed = new Set<string>();
      for (const h of res.data.history || []) {
        for (const m of h.messagesAdded || []) {
          if (m.message?.id) changed.add(m.message.id);
        }
        for (const m of h.labelsAdded || []) {
          if (m.message?.id) changed.add(m.message.id);
        }
        for (const m of h.labelsRemoved || []) {
          if (m.message?.id) changed.add(m.message.id);
        }
      }
      return {
        latestHistoryId: res.data.historyId || startHistoryId,
        changedMessageIds: Array.from(changed),
        historyExpired: false,
      };
    } catch (err: any) {
      if (err?.code === 404 || err?.status === 404) {
        const profile = await gmail.users.getProfile({ userId: "me" });
        return {
          latestHistoryId: profile.data.historyId || null,
          changedMessageIds: [],
          historyExpired: true,
        };
      }
      throw err;
    }
  });
}
