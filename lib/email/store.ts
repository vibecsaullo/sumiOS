import fs from "fs";
import os from "os";
import path from "path";
import {
  ConnectedAccount,
  UserEmailConnection,
  EmailMessage,
  EmailFolder,
  EmailActionType,
} from "./types";

const BASE_RUNTIME_DIR = process.env.VERCEL ? os.tmpdir() : process.cwd();
const DATA_DIR = path.join(BASE_RUNTIME_DIR, ".data");
const EMAIL_CACHE_DIR = path.join(BASE_RUNTIME_DIR, ".email_cache");
const CONNECTIONS_FILE = path.join(DATA_DIR, "email-connections.json");
const MOCK_MESSAGES_FILE = path.join(DATA_DIR, "mock-messages.json");

export const DEFAULT_USER_ID = "user_saas_default";

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(EMAIL_CACHE_DIR)) {
      fs.mkdirSync(EMAIL_CACHE_DIR, { recursive: true });
    }
  } catch {}
}

function sanitizeEmailKey(email: string): string {
  return email.toLowerCase().trim().replace(/[^a-z0-9._-]/g, "_");
}

function getFolderCachePath(email: string, folder: EmailFolder): string {
  ensureDataDir();
  return path.join(EMAIL_CACHE_DIR, `${sanitizeEmailKey(email)}_${folder}.json`);
}

function getOverridesPath(email: string): string {
  ensureDataDir();
  return path.join(EMAIL_CACHE_DIR, `${sanitizeEmailKey(email)}_overrides.json`);
}

function getBodiesCachePath(email: string): string {
  ensureDataDir();
  return path.join(EMAIL_CACHE_DIR, `${sanitizeEmailKey(email)}_bodies.json`);
}

export function getCachedEmailBody(
  email: string,
  messageId: string
): { body: string; bodyHtml?: string; attachments?: EmailMessage["attachments"] } | null {
  const filePath = getBodiesCachePath(email);
  if (!fs.existsSync(filePath)) return null;
  try {
    const map = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return map[messageId] || null;
  } catch {
    return null;
  }
}

export function saveCachedEmailBody(
  email: string,
  messageId: string,
  data: { body: string; bodyHtml?: string; attachments?: EmailMessage["attachments"] }
) {
  const filePath = getBodiesCachePath(email);
  let map: Record<string, any> = {};
  if (fs.existsSync(filePath)) {
    try {
      map = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    } catch {
      map = {};
    }
  }
  map[messageId] = data;
  // Manter até 300 corpos em cache por conta
  const keys = Object.keys(map);
  if (keys.length > 300) {
    for (const k of keys.slice(0, keys.length - 300)) {
      delete map[k];
    }
  }
  void fs.promises.writeFile(filePath, JSON.stringify(map), "utf-8").catch(() => {});
}

export interface EmailLocalOverrides {
  readMap: Record<string, boolean>;
  starredMap: Record<string, boolean>;
  folderMap: Record<string, EmailFolder | "deleted">;
}

export function loadEmailOverrides(email: string): EmailLocalOverrides {
  const filePath = getOverridesPath(email);
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      return {
        readMap: parsed.readMap || {},
        starredMap: parsed.starredMap || {},
        folderMap: parsed.folderMap || {},
      };
    } catch {}
  }
  return { readMap: {}, starredMap: {}, folderMap: {} };
}

export function saveEmailOverrides(email: string, overrides: EmailLocalOverrides) {
  const filePath = getOverridesPath(email);
  try {
    fs.writeFileSync(filePath, JSON.stringify(overrides, null, 2), "utf-8");
  } catch {}
}

export function applyOverridesToMessages(
  email: string,
  folder: EmailFolder,
  messages: EmailMessage[]
): EmailMessage[] {
  const ov = loadEmailOverrides(email);
  let bodiesMap: Record<string, any> = {};
  const bodiesPath = getBodiesCachePath(email);
  if (fs.existsSync(bodiesPath)) {
    try {
      bodiesMap = JSON.parse(fs.readFileSync(bodiesPath, "utf-8"));
    } catch {}
  }
  const result: EmailMessage[] = [];

  for (const msg of messages) {
    const forcedFolder = ov.folderMap[msg.id];
    if (forcedFolder === "deleted") continue;
    if (forcedFolder && forcedFolder !== folder) continue;

    const cachedBody = bodiesMap[msg.id];

    result.push({
      ...msg,
      body: cachedBody?.body || msg.body,
      bodyHtml: cachedBody?.bodyHtml || msg.bodyHtml,
      attachments: cachedBody?.attachments || msg.attachments,
      bodyLoaded: Boolean(cachedBody || msg.bodyLoaded),
      folder: forcedFolder || msg.folder || folder,
      isRead: ov.readMap[msg.id] !== undefined ? ov.readMap[msg.id] : msg.isRead,
      isStarred:
        ov.starredMap[msg.id] !== undefined ? ov.starredMap[msg.id] : Boolean(msg.isStarred),
    });
  }

  return result;
}

export function getCachedEmailMessages(
  email: string,
  folder: EmailFolder
): { messages: EmailMessage[]; nextPageToken?: string; updatedAt?: number } | null {
  const filePath = getFolderCachePath(email, folder);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const data = JSON.parse(raw);
    const list: EmailMessage[] = Array.isArray(data.messages) ? data.messages : [];
    return {
      messages: applyOverridesToMessages(email, folder, list),
      nextPageToken: data.nextPageToken || undefined,
      updatedAt: data.updatedAt,
    };
  } catch {
    return null;
  }
}

export function saveCachedEmailMessages(
  email: string,
  folder: EmailFolder,
  messages: EmailMessage[],
  nextPageToken?: string
) {
  const filePath = getFolderCachePath(email, folder);
  try {
    const filtered = applyOverridesToMessages(email, folder, messages);
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        {
          updatedAt: Date.now(),
          nextPageToken: nextPageToken || undefined,
          messages: filtered,
        },
        null,
        2
      ),
      "utf-8"
    );
  } catch (err) {
    console.error("Erro ao salvar cache de e-mail:", err);
  }
}

export function applyLocalEmailActionToCache(
  email: string,
  messageId: string,
  action: EmailActionType,
  starredValue?: boolean
) {
  const ov = loadEmailOverrides(email);
  const folders: EmailFolder[] = ["inbox", "sent", "archived", "spam", "trash"];
  let targetMsgObj: EmailMessage | null = null;

  // Locate the message in any folder cache so we can move it if needed
  for (const f of folders) {
    const p = getFolderCachePath(email, f);
    if (!fs.existsSync(p)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
      const list: EmailMessage[] = Array.isArray(parsed.messages) ? parsed.messages : [];
      const found = list.find((m) => m.id === messageId);
      if (found && !targetMsgObj) {
        targetMsgObj = found;
      }
    } catch {}
  }

  switch (action) {
    case "markRead":
      ov.readMap[messageId] = true;
      break;
    case "markUnread":
      ov.readMap[messageId] = false;
      break;
    case "toggleStar": {
      const nextStar =
        starredValue !== undefined
          ? starredValue
          : !(ov.starredMap[messageId] ?? targetMsgObj?.isStarred ?? false);
      ov.starredMap[messageId] = nextStar;
      break;
    }
    case "archive":
      ov.folderMap[messageId] = "archived";
      break;
    case "unarchive":
      ov.folderMap[messageId] = "inbox";
      break;
    case "trash":
      ov.folderMap[messageId] = "trash";
      break;
    case "spam":
      ov.folderMap[messageId] = "spam";
      break;
    case "deleteForever":
      ov.folderMap[messageId] = "deleted";
      break;
  }

  saveEmailOverrides(email, ov);

  // Update each folder cache file on disk
  const moveTargetFolder = ov.folderMap[messageId];
  for (const f of folders) {
    const p = getFolderCachePath(email, f);
    let parsed: any = { updatedAt: Date.now(), messages: [] };
    if (fs.existsSync(p)) {
      try {
        parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
      } catch {}
    }
    let list: EmailMessage[] = Array.isArray(parsed.messages) ? parsed.messages : [];

    if (moveTargetFolder && moveTargetFolder !== f) {
      list = list.filter((m) => m.id !== messageId);
    } else if (
      moveTargetFolder === f &&
      targetMsgObj &&
      !list.some((m) => m.id === messageId)
    ) {
      list.unshift({ ...targetMsgObj, folder: f });
    }

    list = list.map((m) => {
      if (m.id !== messageId) return m;
      return {
        ...m,
        isRead: ov.readMap[messageId] !== undefined ? ov.readMap[messageId] : m.isRead,
        isStarred:
          ov.starredMap[messageId] !== undefined ? ov.starredMap[messageId] : m.isStarred,
      };
    });

    try {
      fs.writeFileSync(p, JSON.stringify({ ...parsed, messages: list }, null, 2), "utf-8");
    } catch {}
  }
}

function readRawStore(): Record<string, any> {
  ensureDataDir();
  if (!fs.existsSync(CONNECTIONS_FILE)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(CONNECTIONS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function writeRawStore(data: Record<string, any>) {
  ensureDataDir();
  fs.writeFileSync(CONNECTIONS_FILE, JSON.stringify(data, null, 2), "utf-8");
}

function getUserAccountsList(userId = DEFAULT_USER_ID): ConnectedAccount[] {
  const store = readRawStore();
  const userData = store[userId];
  if (!userData) return [];

  if (userData.emailAddress && userData.accessToken) {
    const migratedAccount: ConnectedAccount = {
      id: userData.emailAddress,
      email: userData.emailAddress,
      provider: userData.provider || "google",
      tokens: {
        accessToken: userData.accessToken,
        refreshToken: userData.refreshToken || "",
        expiresAt: userData.expiresAt || Date.now() + 3600 * 1000,
      },
      active: true,
      createdAt: userData.createdAt || new Date().toISOString(),
    };
    store[userId] = { accounts: [migratedAccount] };
    writeRawStore(store);
    return [migratedAccount];
  }

  if (Array.isArray(userData.accounts)) {
    return userData.accounts;
  }

  if (typeof userData === "object") {
    return Object.values(userData);
  }

  return [];
}

function saveUserAccountsList(accounts: ConnectedAccount[], userId = DEFAULT_USER_ID) {
  const store = readRawStore();
  store[userId] = { accounts };
  writeRawStore(store);
}

// ----------------------------------------------------
// MULTI-ACCOUNT MANAGEMENT
// ----------------------------------------------------
function isSupabaseUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

async function getSupabaseAdmin() {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  return createSupabaseAdminClient();
}

async function getActiveOrgCookie(): Promise<string | null> {
  try {
    const { cookies } = await import("next/headers");
    return cookies().get("sumios_org_id")?.value || null;
  } catch {
    return null;
  }
}

function mapRowToConnectedAccount(row: any): ConnectedAccount {
  return {
    id: row.account_email || row.id,
    email: row.account_email,
    provider: row.provider,
    name: row.account_name || row.account_email,
    active: Boolean(row.is_active),
    tokens: {
      accessToken: row.access_token || "",
      refreshToken: row.refresh_token || undefined,
      expiresAt: Number(row.expires_at || 0),
    },
    createdAt: row.created_at || new Date().toISOString(),
  };
}

async function resolveEmailOrgId(admin: any, userId: string): Promise<string | null> {
  let orgId = await getActiveOrgCookie();
  if (!orgId) {
    const { data: mem } = await admin
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .neq("status", "suspended")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    orgId = mem?.organization_id || null;
  }
  return orgId;
}

export async function getConnectedAccounts(
  userId = DEFAULT_USER_ID
): Promise<ConnectedAccount[]> {
  if (isSupabaseUuid(userId)) {
    const admin = await getSupabaseAdmin();
    if (admin) {
      const orgId = await resolveEmailOrgId(admin, userId);
      if (!orgId) return [];
      const { data, error } = await admin
        .from("email_connections")
        .select("*")
        .eq("organization_id", orgId)
        .eq("user_id", userId)
        .order("is_active", { ascending: false });
      if (!error && data) {
        return data.map(mapRowToConnectedAccount);
      }
      return [];
    }
  }
  return getUserAccountsList(userId);
}

export async function getActiveAccount(
  userId = DEFAULT_USER_ID
): Promise<ConnectedAccount | null> {
  const accounts = await getConnectedAccounts(userId);
  if (accounts.length === 0) return null;
  const active = accounts.find((a) => a.active);
  return active || accounts[0] || null;
}

export async function setActiveAccount(
  emailOrId: string,
  userId = DEFAULT_USER_ID
): Promise<ConnectedAccount | null> {
  if (isSupabaseUuid(userId)) {
    const admin = await getSupabaseAdmin();
    if (admin) {
      const orgId = await resolveEmailOrgId(admin, userId);
      if (!orgId) return null;
      const { data: rows } = await admin
        .from("email_connections")
        .select("*")
        .eq("organization_id", orgId)
        .eq("user_id", userId);
      const targetRow = (rows || []).find(
        (r: any) =>
          r.id === emailOrId ||
          String(r.account_email || "").toLowerCase() === emailOrId.toLowerCase()
      );
      if (!targetRow) return null;
      await admin
        .from("email_connections")
        .update({ is_active: false })
        .eq("organization_id", orgId)
        .eq("user_id", userId);
      await admin
        .from("email_connections")
        .update({ is_active: true })
        .eq("organization_id", orgId)
        .eq("id", targetRow.id);
      return { ...mapRowToConnectedAccount(targetRow), active: true };
    }
  }

  const accounts = getUserAccountsList(userId);
  let newlyActive: ConnectedAccount | null = null;

  const updated = accounts.map((acc) => {
    const isTarget =
      acc.id === emailOrId || acc.email.toLowerCase() === emailOrId.toLowerCase();
    if (isTarget) {
      newlyActive = { ...acc, active: true };
      return newlyActive;
    }
    return { ...acc, active: false };
  });

  if (newlyActive) {
    saveUserAccountsList(updated, userId);
  }

  return newlyActive;
}

export async function saveConnectedAccount(
  account: ConnectedAccount,
  userId = DEFAULT_USER_ID
): Promise<void> {
  if (isSupabaseUuid(userId)) {
    const admin = await getSupabaseAdmin();
    if (admin) {
      let orgId = await getActiveOrgCookie();
      if (!orgId) {
        const { data: mem } = await admin
          .from("organization_members")
          .select("organization_id")
          .eq("user_id", userId)
          .neq("status", "suspended")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        orgId = mem?.organization_id || null;
      }
      if (!orgId) {
        throw new Error("Workspace ativo não encontrado para vincular a conta de e-mail.");
      }

      const { data: existingRows } = await admin
        .from("email_connections")
        .select("id, account_email, refresh_token, is_active")
        .eq("organization_id", orgId)
        .eq("user_id", userId);

      const shouldBeActive =
        account.active ?? (!existingRows || existingRows.length === 0);

      if (shouldBeActive && existingRows && existingRows.length > 0) {
        await admin
          .from("email_connections")
          .update({ is_active: false })
          .eq("organization_id", orgId)
          .eq("user_id", userId);
      }

      const prev = (existingRows || []).find(
        (r: any) =>
          String(r.account_email || "").toLowerCase() === account.email.toLowerCase()
      );

      await admin.from("email_connections").upsert(
        {
          user_id: userId,
          organization_id: orgId,
          provider: account.provider,
          account_email: account.email,
          account_name: account.name || account.email,
          access_token: account.tokens.accessToken,
          refresh_token: account.tokens.refreshToken || prev?.refresh_token || null,
          expires_at: account.tokens.expiresAt || 0,
          is_active: shouldBeActive ? true : Boolean(prev?.is_active),
        },
        { onConflict: "user_id,provider,account_email" }
      );
      return;
    }
  }

  const accounts = getUserAccountsList(userId);
  const targetEmail = account.email.toLowerCase();
  const shouldBeActive = account.active ?? (accounts.length === 0);

  const existingIdx = accounts.findIndex(
    (a) => a.email.toLowerCase() === targetEmail || a.id === account.id
  );

  let updatedAccounts: ConnectedAccount[];

  if (existingIdx >= 0) {
    updatedAccounts = accounts.map((a, idx) => {
      if (idx === existingIdx) {
        return {
          ...a,
          ...account,
          tokens: {
            accessToken: account.tokens.accessToken || a.tokens.accessToken,
            // Preservar refreshToken anterior caso o provedor não reenvie no login
            refreshToken: account.tokens.refreshToken || a.tokens.refreshToken,
            expiresAt: account.tokens.expiresAt || a.tokens.expiresAt,
          },
          active: shouldBeActive ? true : a.active,
        };
      }
      return shouldBeActive ? { ...a, active: false } : a;
    });
  } else {
    const cleanList = shouldBeActive
      ? accounts.map((a) => ({ ...a, active: false }))
      : accounts;
    updatedAccounts = [
      {
        ...account,
        id: account.id || account.email,
        active: shouldBeActive,
        createdAt: account.createdAt || new Date().toISOString(),
      },
      ...cleanList,
    ];
  }

  saveUserAccountsList(updatedAccounts, userId);
}

export async function disconnectAccount(
  emailOrId: string,
  userId = DEFAULT_USER_ID
): Promise<boolean> {
  if (isSupabaseUuid(userId)) {
    const admin = await getSupabaseAdmin();
    if (admin) {
      const orgId = await resolveEmailOrgId(admin, userId);
      if (!orgId) return false;
      const { data: rows } = await admin
        .from("email_connections")
        .select("id, account_email, is_active")
        .eq("organization_id", orgId)
        .eq("user_id", userId);
      const targetRow = (rows || []).find(
        (r: any) =>
          r.id === emailOrId ||
          String(r.account_email || "").toLowerCase() === emailOrId.toLowerCase()
      );
      if (!targetRow) return false;
      await admin
        .from("email_connections")
        .delete()
        .eq("organization_id", orgId)
        .eq("id", targetRow.id);
      const remaining = (rows || []).filter((r: any) => r.id !== targetRow.id);
      if (remaining.length > 0 && !remaining.some((r: any) => r.is_active)) {
        await admin
          .from("email_connections")
          .update({ is_active: true })
          .eq("organization_id", orgId)
          .eq("id", remaining[0].id);
      }
      return true;
    }
  }

  const accounts = getUserAccountsList(userId);
  const filtered = accounts.filter(
    (a) => a.id !== emailOrId && a.email.toLowerCase() !== emailOrId.toLowerCase()
  );

  if (filtered.length === accounts.length) {
    return false;
  }

  const hadActive = filtered.some((a) => a.active);
  if (!hadActive && filtered.length > 0) {
    filtered[0].active = true;
  }

  saveUserAccountsList(filtered, userId);
  return true;
}

export async function updateAccountTokens(
  emailOrId: string,
  accessToken: string,
  expiresAt: number,
  userId = DEFAULT_USER_ID,
  refreshToken?: string
): Promise<void> {
  if (isSupabaseUuid(userId)) {
    const admin = await getSupabaseAdmin();
    if (admin) {
      const orgId = await resolveEmailOrgId(admin, userId);
      if (!orgId) return;
      const { data: rows } = await admin
        .from("email_connections")
        .select("id, account_email, refresh_token")
        .eq("organization_id", orgId)
        .eq("user_id", userId);
      const targetRow = (rows || []).find(
        (r: any) =>
          r.id === emailOrId ||
          String(r.account_email || "").toLowerCase() === emailOrId.toLowerCase()
      );
      if (targetRow) {
        await admin
          .from("email_connections")
          .update({
            access_token: accessToken,
            expires_at: expiresAt,
            refresh_token: refreshToken || targetRow.refresh_token || null,
          })
          .eq("organization_id", orgId)
          .eq("id", targetRow.id);
      }
      return;
    }
  }

  const accounts = getUserAccountsList(userId);
  const updated = accounts.map((a) => {
    if (a.id === emailOrId || a.email.toLowerCase() === emailOrId.toLowerCase()) {
      return {
        ...a,
        tokens: {
          ...a.tokens,
          accessToken,
          expiresAt,
          refreshToken: refreshToken || a.tokens.refreshToken,
        },
      };
    }
    return a;
  });

  saveUserAccountsList(updated, userId);
}

// ----------------------------------------------------
// BACKWARD COMPATIBILITY ADAPTERS
// ----------------------------------------------------
export async function getUserEmailConnection(
  userId = DEFAULT_USER_ID
): Promise<UserEmailConnection | null> {
  const active = await getActiveAccount(userId);
  if (!active) return null;

  return {
    id: active.id,
    userId,
    provider: active.provider,
    emailAddress: active.email,
    accessToken: active.tokens.accessToken,
    refreshToken: active.tokens.refreshToken,
    expiresAt: active.tokens.expiresAt,
    createdAt: active.createdAt || new Date().toISOString(),
  };
}

export async function saveUserEmailConnection(
  conn: UserEmailConnection
): Promise<void> {
  const account: ConnectedAccount = {
    id: conn.emailAddress,
    email: conn.emailAddress,
    provider: conn.provider,
    tokens: {
      accessToken: conn.accessToken,
      refreshToken: conn.refreshToken,
      expiresAt: conn.expiresAt,
    },
    active: true,
    createdAt: conn.createdAt,
  };
  await saveConnectedAccount(account, conn.userId);
}

export async function deleteUserEmailConnection(
  userId = DEFAULT_USER_ID
): Promise<boolean> {
  const active = await getActiveAccount(userId);
  if (!active) return false;
  return await disconnectAccount(active.id, userId);
}

export async function updateConnectionTokens(
  userId: string,
  accessToken: string,
  expiresAt: number,
  emailOrId?: string,
  refreshToken?: string
): Promise<void> {
  if (emailOrId) {
    await updateAccountTokens(emailOrId, accessToken, expiresAt, userId, refreshToken);
    return;
  }
  const active = await getActiveAccount(userId);
  if (active) {
    await updateAccountTokens(active.id, accessToken, expiresAt, userId, refreshToken);
  }
}

// ----------------------------------------------------
// MOCK DATA GENERATOR (ONLY FOR EXPLICIT MOCK ACCOUNTS)
// ----------------------------------------------------
export function getInitialMockMessages(
  userEmail: string,
  provider: "google" | "microsoft",
  folder: EmailFolder = "inbox"
): EmailMessage[] {
  ensureDataDir();
  if (fs.existsSync(MOCK_MESSAGES_FILE)) {
    try {
      const raw = fs.readFileSync(MOCK_MESSAGES_FILE, "utf-8");
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        return list.filter((m) => (m.folder || "inbox") === folder);
      }
    } catch {}
  }

  const defaultList: EmailMessage[] = [
    {
      id: "msg-101",
      threadId: "th-101",
      from: "Lucas Albuquerque <lucas@acmebranding.com>",
      to: userEmail,
      subject: "Aprovação das telas da Fase 1 - Branding & Design System",
      snippet:
        "Oi Saullo, dei uma olhada no Figma do SumiOS e o caminho 2 com cores pastel ficou sensacional! Podemos seguir com o desenvolvimento...",
      body: `Oi Saullo, tudo bem?

Dei uma olhada detalhada nas pranchas do Figma ontem à noite e a direção estética com o Design System Tifólio ficou simplesmente impecável! 

Os cartões com cantos orgânicos arredondados e as tags em cores pastel (menta e lavanda) dão um contraste limpo no fundo escuro.

Pode emitir a fatura da Fase 1 que já deixei pré-aprovado com o nosso setor financeiro. Seguimos para a etapa de implementação dos fluxos na próxima segunda?

Segue anexo o documento de aprovação formal assinado.

Um abraço,
Lucas Albuquerque
Head de Produto · Acme Branding`,
      date: "Hoje às 10:42",
      isRead: false,
      isStarred: true,
      folder: "inbox",
      provider,
      attachments: [
        {
          id: "att-101",
          filename: "Termo_Aprovacao_Design_Fase1.pdf",
          mimeType: "application/pdf",
          size: "1.4 MB",
        },
      ],
    },
    {
      id: "msg-102",
      threadId: "th-102",
      from: "Juliana Rocha <juliana@luminahealth.io>",
      to: userEmail,
      subject: "Dúvida sobre o cronograma de entrega do CRM comercial",
      snippet:
        "Perfeito, combinamos a call na próxima terça às 14h para repassar o backlog e a esteira do Kanban comercial...",
      body: `Olá Saullo,

Confirmado para nossa call de alinhamento na terça-feira às 14:00 via Google Meet. 

Gostaria de ver como ficou o módulo de Leads e a esteira dinâmica de colunas. Nosso time de vendas está animado para começar a rodar as prospecções direto por lá.

Atenciosamente,
Juliana Rocha
COO · Lumina Health`,
      date: "Ontem às 16:15",
      isRead: true,
      isStarred: false,
      folder: "inbox",
      provider,
    },
  ];

  fs.writeFileSync(MOCK_MESSAGES_FILE, JSON.stringify(defaultList, null, 2), "utf-8");
  return defaultList.filter((m) => (m.folder || "inbox") === folder);
}

export function saveMockMessage(msg: EmailMessage) {
  ensureDataDir();
  let list: EmailMessage[] = [];
  if (fs.existsSync(MOCK_MESSAGES_FILE)) {
    try {
      list = JSON.parse(fs.readFileSync(MOCK_MESSAGES_FILE, "utf-8"));
    } catch {
      list = [];
    }
  }
  list.unshift(msg);
  fs.writeFileSync(MOCK_MESSAGES_FILE, JSON.stringify(list, null, 2), "utf-8");
}
