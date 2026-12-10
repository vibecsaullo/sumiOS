import { AsyncLocalStorage } from 'async_hooks'
import { APP_TIMEZONE } from '@/lib/date/timezone'
import { EventEmitter } from 'events'
import fs from 'fs'
import os from 'os'
import path from 'path'
import QRCode from 'qrcode'
import { buildBrPhoneVariants, isIgnoredNoiseJid } from './identity'
import { mirrorWhatsAppMediaToStorage } from './media-mirror'
import {
  createSupabaseAdminClient,
  getOrCreateWhatsAppInstanceName,
} from '@/lib/supabase/admin'
import { requireModuleOrgContext } from '@/lib/supabase/org'
import type { WhatsAppDeletedScope, WhatsAppLabel, WhatsAppMessage, WhatsAppReplyInfo } from './types'
import {
  applyMessageEditInDb,
  applyReactionToMessageInDb,
  createPendingOutboundMessageInDb,
  finalizePendingOutboundMessageInDb,
  getConnectionContextByInstance,
  getConnectionLastTimestampFromDb,
  getDeletedMessagesMapFromDb,
  loadPersistedChatStatesFromDb,
  mapDbDeletedScopeToUi,
  markChatReadInDb,
  persistIncomingOrSentMessage,
  persistLabelsToDb,
  recordWebhookIdempotency,
  recordWhatsAppAudit,
  resolveOrUpsertContactAndChat,
  softDeleteMessageInDb,
  syncConnectionStatusToDb,
  updateChatArchiveInDb,
  updateConnectionLastTimestampInDb,
  updateContactCrmNameInDb,
  updateMessageStatusMonotonic,
} from './repository'

const EVOLUTION_URL = (
  process.env.EVOLUTION_API_URL || 'https://evolution-api-production-df80c9e9.up.railway.app'
).replace(/\/+$/, '')

const EVOLUTION_KEY =
  process.env.EVOLUTION_API_KEY ||
  '449c4a81d89302a2782c2af369176722c5d650e374142cf139218b556b3aeba6'

const DEFAULT_INSTANCE_NAME = process.env.EVOLUTION_INSTANCE || 'sumios'

const PUBLIC_APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXTAUTH_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '') ||
  'https://sumios-production.up.railway.app'
).replace(/\/+$/, '')

const BASE_WPP_DIR = path.join(process.env.VERCEL ? os.tmpdir() : process.cwd(), '.wpp_auth')

function getMetaFilePath(): string {
  return path.join(BASE_WPP_DIR, `meta_${getCurrentInstanceName()}.json`)
}

interface ChatMetaStore {
  favorites: string[]
  lists: Record<string, string[]>
  labels?: WhatsAppLabel[]
  chatLabels?: Record<string, string[]>
  removedChatLabels?: Record<string, string[]>
  blocked: string[]
  archived: string[]
  deleted: string[]
  deletedMessageIds?: Record<string, string[]>
  clearedAt: Record<string, number>
  mutedUntil: Record<string, number>
  readAt: Record<string, number>
  unreadBase: Record<string, number>
}

interface EvoInstanceState {
  evoEmitter: EventEmitter
  evoStatus: 'disconnected' | 'connecting' | 'connected'
  evoQR: string | null
  evoProfile: { name: string; number: string; connectedAt: string } | null
  evoChats: any[]
  evoContacts: Record<string, { name: string; crmName?: string; verifiedName?: string; pushName?: string; avatar?: string }>
  evoMessages: Record<string, any[]>
  evoMediaCache: Record<string, string>
  evoOnlineUntil: Record<string, number>
  evoReadAt: Record<string, number>
  evoUnreadBase: Record<string, number>
  evoLastRawEvoUnread: Record<string, number>
  evoLidToPhone: Record<string, string>
  evoPhoneToLid: Record<string, string>
  evoLidProbeAt: Record<string, number>
  evoPicMissingUntil: Record<string, number>
  evoCrmDirectory: Record<string, string>
  evoMeta: ChatMetaStore | null
  evoLastFetchChatsAt: number
  evoLastContactsSyncAt?: number
  evoInFlightFetchChats?: Promise<any[]> | null
  evoWebhookConfigured: boolean
  evoMetaHydrated?: boolean
}

const evoInstanceAls = new AsyncLocalStorage<string>()

export function getCurrentInstanceName(): string {
  return evoInstanceAls.getStore() || DEFAULT_INSTANCE_NAME
}

export function runWithWhatsAppInstance<T>(instanceName: string, fn: () => T): T {
  return evoInstanceAls.run(instanceName, fn)
}

const globalStore = global as typeof global & {
  evoInstances?: Record<string, EvoInstanceState>
}
if (!globalStore.evoInstances) {
  globalStore.evoInstances = {}
}

function createEmptyInstanceState(): EvoInstanceState {
  const emitter = new EventEmitter()
  emitter.setMaxListeners(50)
  return {
    evoEmitter: emitter,
    evoStatus: 'disconnected',
    evoQR: null,
    evoProfile: null,
    evoChats: [],
    evoContacts: {},
    evoMessages: {},
    evoMediaCache: {},
    evoOnlineUntil: {},
    evoReadAt: {},
    evoUnreadBase: {},
    evoLastRawEvoUnread: {},
    evoLidToPhone: {},
    evoPhoneToLid: {},
    evoLidProbeAt: {},
    evoPicMissingUntil: {},
    evoCrmDirectory: {},
    evoMeta: null,
    evoLastFetchChatsAt: 0,
    evoLastContactsSyncAt: 0,
    evoInFlightFetchChats: null,
    evoWebhookConfigured: false,
    evoMetaHydrated: false,
  }
}

function getInstanceState(instanceName = getCurrentInstanceName()): EvoInstanceState {
  if (!globalStore.evoInstances![instanceName]) {
    globalStore.evoInstances![instanceName] = createEmptyInstanceState()
  }
  return globalStore.evoInstances![instanceName]
}

const g = new Proxy({} as EvoInstanceState, {
  get(_target, prop: keyof EvoInstanceState) {
    return getInstanceState()[prop]
  },
  set(_target, prop: keyof EvoInstanceState, value: any) {
    ;(getInstanceState() as any)[prop] = value
    return true
  },
})

const WHATSAPP_LABEL_PALETTE = [
  '#00a884', '#53bdeb', '#ff7f50', '#ffd166', '#a78bfa',
  '#f472b6', '#34d399', '#60a5fa', '#fb923c', '#f87171',
  '#2dd4bf', '#818cf8', '#e879f9', '#facc15', '#4ade80',
  '#38bdf8', '#fb7185', '#c084fc', '#a3e635', '#94a3b8',
]

function resolveLabelColor(rawColor: any, fallbackIdx = 0): string {
  if (typeof rawColor === 'string' && rawColor.startsWith('#')) return rawColor
  const num = Number(rawColor)
  if (Number.isFinite(num) && num >= 0) {
    return WHATSAPP_LABEL_PALETTE[num % WHATSAPP_LABEL_PALETTE.length]
  }
  return WHATSAPP_LABEL_PALETTE[fallbackIdx % WHATSAPP_LABEL_PALETTE.length]
}

function extractLabelIds(raw: any): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => {
      if (typeof item === 'string' || typeof item === 'number') return String(item)
      if (item && typeof item === 'object') {
        return String(item.labelId || item.id || item.value || '')
      }
      return ''
    })
    .filter(Boolean)
}

function normalizeMetaStore(parsed: any): ChatMetaStore {
  return {
    favorites: Array.isArray(parsed?.favorites) ? parsed.favorites : [],
    lists:
      parsed?.lists && typeof parsed.lists === 'object'
        ? parsed.lists
        : { 'Leads Quentes': [], Clientes: [] },
    labels: Array.isArray(parsed?.labels) ? parsed.labels : [],
    chatLabels:
      parsed?.chatLabels && typeof parsed.chatLabels === 'object' ? parsed.chatLabels : {},
    removedChatLabels:
      parsed?.removedChatLabels && typeof parsed.removedChatLabels === 'object'
        ? parsed.removedChatLabels
        : {},
    blocked: Array.isArray(parsed?.blocked) ? parsed.blocked : [],
    archived: Array.isArray(parsed?.archived) ? parsed.archived : [],
    deleted: Array.isArray(parsed?.deleted) ? parsed.deleted : [],
    deletedMessageIds:
      parsed?.deletedMessageIds && typeof parsed.deletedMessageIds === 'object'
        ? parsed.deletedMessageIds
        : {},
    clearedAt: parsed?.clearedAt && typeof parsed.clearedAt === 'object' ? parsed.clearedAt : {},
    mutedUntil: parsed?.mutedUntil && typeof parsed.mutedUntil === 'object' ? parsed.mutedUntil : {},
    readAt: parsed?.readAt && typeof parsed.readAt === 'object' ? parsed.readAt : {},
    unreadBase: parsed?.unreadBase && typeof parsed.unreadBase === 'object' ? parsed.unreadBase : {},
  }
}

async function hydrateInstanceMetaFromSupabase(
  instanceName: string,
  forceRefresh = false
): Promise<void> {
  const state = getInstanceState(instanceName)
  if (!forceRefresh && (state.evoMetaHydrated || state.evoMeta)) return
  state.evoMetaHydrated = true
  try {
    const admin = createSupabaseAdminClient()
    if (!admin) return
    const { data } = await admin
      .from('whatsapp_connections')
      .select('meta_json')
      .eq('instance_name', instanceName)
      .maybeSingle()
    if (data?.meta_json && typeof data.meta_json === 'object' && Object.keys(data.meta_json).length > 0) {
      state.evoMeta = normalizeMetaStore(data.meta_json)
    }
  } catch {}
}

async function syncMetaToSupabase(instanceName: string, meta: ChatMetaStore): Promise<void> {
  try {
    const admin = createSupabaseAdminClient()
    if (!admin) return
    await admin
      .from('whatsapp_connections')
      .update({ meta_json: meta })
      .eq('instance_name', instanceName)
  } catch {}
}

export async function runWithCurrentUserWhatsApp<T>(fn: () => Promise<T>): Promise<T> {
  const auth = await requireModuleOrgContext('whatsapp')
  if (!auth.ok) {
    return Response.json({ error: auth.error }, { status: auth.status }) as unknown as T
  }
  const instanceName = await getOrCreateWhatsAppInstanceName(auth.ctx.userId)
  await hydrateInstanceMetaFromSupabase(instanceName, true)
  return evoInstanceAls.run(instanceName, fn)
}

export function getEmitter(): EventEmitter {
  return g.evoEmitter
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
async function evoFetch(endpoint: string, options: RequestInit = {}, timeoutMs = 12000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${EVOLUTION_URL}${endpoint}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        apikey: EVOLUTION_KEY,
        ...(options.headers || {}),
      },
      cache: 'no-store',
    })
    const text = await res.text()
    let data: any = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    return { ok: res.ok, status: res.status, data }
  } finally {
    clearTimeout(timer)
  }
}

function loadMetaStore(): ChatMetaStore {
  if (g.evoMeta) return g.evoMeta
  const metaPath = getMetaFilePath()
  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf-8'))
      g.evoMeta = normalizeMetaStore(parsed)
      return g.evoMeta
    } catch {}
  }
  g.evoMeta = normalizeMetaStore({})
  return g.evoMeta
}

function saveMetaStore(meta: ChatMetaStore) {
  g.evoMeta = meta
  const inst = getCurrentInstanceName()
  try {
    if (!fs.existsSync(BASE_WPP_DIR)) fs.mkdirSync(BASE_WPP_DIR, { recursive: true })
    fs.writeFileSync(getMetaFilePath(), JSON.stringify(meta, null, 2), 'utf-8')
  } catch {}
  void syncMetaToSupabase(inst, meta)
}

export function getMetaLists(): string[] {
  return Object.keys(loadMetaStore().lists || {})
}

export function getLabels(): WhatsAppLabel[] {
  return loadMetaStore().labels || []
}

function linkAltJid(jidA?: string | null, jidB?: string | null) {
  if (!jidA || !jidB || jidA === jidB) return
  if (jidA.endsWith('@lid') && jidB.endsWith('@s.whatsapp.net')) {
    g.evoLidToPhone[jidA] = jidB
    g.evoPhoneToLid[jidB] = jidA
  } else if (jidB.endsWith('@lid') && jidA.endsWith('@s.whatsapp.net')) {
    g.evoLidToPhone[jidB] = jidA
    g.evoPhoneToLid[jidA] = jidB
  }
}

function toCanonicalChatId(jid?: string | null, altJid?: string | null): string {
  if (!jid) return ''
  linkAltJid(jid, altJid)
  if (jid.endsWith('@lid') && g.evoLidToPhone[jid]) {
    return g.evoLidToPhone[jid]
  }
  return jid
}

function getAllLinkedJids(chatId: string): string[] {
  const set = new Set<string>([chatId])
  if (g.evoLidToPhone[chatId]) set.add(g.evoLidToPhone[chatId])
  if (g.evoPhoneToLid[chatId]) set.add(g.evoPhoneToLid[chatId])
  return Array.from(set)
}

function toUnixSeconds(ts: any): number {
  if (!ts) return 0
  if (typeof ts === 'string' && isNaN(Number(ts))) {
    const parsed = Math.floor(new Date(ts).getTime() / 1000)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  }
  const n = typeof ts === 'object' && ts?.low !== undefined ? ts.low : Number(ts)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n > 10000000000 ? Math.floor(n / 1000) : Math.floor(n)
}

function formatTime(ts: any): string {
  const sec = toUnixSeconds(ts)
  if (!sec) return ''
  return new Date(sec * 1000).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: APP_TIMEZONE,
  })
}

export function formatChatTimestamp(ts: any): string {
  const sec = toUnixSeconds(ts)
  if (!sec) return ''
  const date = new Date(sec * 1000)
  const tz = APP_TIMEZONE
  const fmtDay = (d: Date) =>
    d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: tz })

  const todayStr = fmtDay(new Date())
  const yesterdayStr = fmtDay(new Date(Date.now() - 86400 * 1000))
  const msgDayStr = fmtDay(date)

  if (msgDayStr === todayStr) {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz })
  }
  if (msgDayStr === yesterdayStr) return 'Ontem'
  return msgDayStr
}

function unwrapMessage(message: any): any {
  if (!message) return null
  if (message.ephemeralMessage?.message) return unwrapMessage(message.ephemeralMessage.message)
  if (message.viewOnceMessage?.message) return unwrapMessage(message.viewOnceMessage.message)
  if (message.viewOnceMessageV2?.message) return unwrapMessage(message.viewOnceMessageV2.message)
  if (message.viewOnceMessageV2Extension?.message)
    return unwrapMessage(message.viewOnceMessageV2Extension.message)
  if (message.documentWithCaptionMessage?.message)
    return unwrapMessage(message.documentWithCaptionMessage.message)
  if (message.editedMessage?.message) return unwrapMessage(message.editedMessage.message)
  if (message.lottieStickerMessage?.message)
    return unwrapMessage(message.lottieStickerMessage.message)
  return message
}

function extractText(message: any): string {
  const inner = unwrapMessage(message)
  if (!inner) return ''
  if (inner.protocolMessage?.editedMessage) {
    return extractText(inner.protocolMessage.editedMessage)
  }

  const templateText =
    inner.templateMessage?.hydratedTemplate?.hydratedContentText ||
    inner.templateMessage?.hydratedFourRowTemplate?.hydratedContentText ||
    inner.templateMessage?.hydratedTemplate?.hydratedTitleText ||
    inner.templateMessage?.fourRowTemplate?.content?.namespace ||
    ''

  const interactiveText =
    inner.interactiveMessage?.body?.text ||
    inner.interactiveMessage?.header?.title ||
    inner.interactiveMessage?.header?.subtitle ||
    ''

  const buttonsText =
    inner.buttonsMessage?.contentText ||
    inner.listMessage?.description ||
    inner.listMessage?.title ||
    inner.templateButtonReplyMessage?.selectedDisplayText ||
    inner.buttonsResponseMessage?.selectedDisplayText ||
    inner.listResponseMessage?.title ||
    ''

  const pollText =
    inner.pollCreationMessage?.name ||
    inner.pollCreationMessageV3?.name ||
    ''

  return (
    inner.conversation ||
    inner.extendedTextMessage?.text ||
    templateText ||
    interactiveText ||
    buttonsText ||
    pollText ||
    inner.imageMessage?.caption ||
    inner.videoMessage?.caption ||
    (inner.audioMessage?.ptt ? '🎤 Áudio' : inner.audioMessage ? '🎵 Áudio' : '') ||
    (inner.documentMessage ? `📎 ${inner.documentMessage.fileName || 'Documento'}` : '') ||
    (inner.stickerMessage ? '🎨 Figurinha' : '') ||
    (inner.locationMessage ? '📍 Localização' : '') ||
    (inner.contactMessage ? `👤 ${inner.contactMessage.displayName || 'Contato'}` : '') ||
    (inner.contactsArrayMessage ? `👤 ${inner.contactsArrayMessage.contacts?.[0]?.displayName || 'Contatos'}` : '') ||
    '[Mensagem]'
  )
}

function parseVcardPhone(vcard?: string): string {
  if (!vcard) return ''
  const telMatch = vcard.match(/TEL[^:]*:([^\r\n]+)/i)
  return telMatch ? telMatch[1].trim() : ''
}

function parseVcardOrg(vcard?: string): string | undefined {
  if (!vcard) return undefined
  const bizMatch = vcard.match(/X-WA-BIZ-NAME[^:]*:([^\r\n]+)/i)
  if (bizMatch?.[1]?.trim()) return bizMatch[1].trim()
  const orgMatch = vcard.match(/ORG[^:]*:([^\r\n;]+)/i)
  return orgMatch?.[1]?.trim() || undefined
}

function buildContactCardItem(c: any) {
  const name = c.displayName || 'Contato'
  const phone = parseVcardPhone(c.vcard)
  const digits = phone.replace(/\D/g, '')
  const jidGuess = digits ? `${digits}@s.whatsapp.net` : ''
  const avatar =
    (jidGuess && g.evoContacts[jidGuess]?.avatar) ||
    (jidGuess && g.evoChats.find((ch) => ch.id === jidGuess)?.avatar) ||
    undefined
  return {
    name,
    phone,
    org: parseVcardOrg(c.vcard),
    avatar,
  }
}

function extractContactCards(message: any): { name: string; phone: string; org?: string; avatar?: string }[] | undefined {
  const inner = unwrapMessage(message)
  if (!inner) return undefined
  if (inner.contactMessage) {
    return [buildContactCardItem(inner.contactMessage)]
  }
  if (Array.isArray(inner.contactsArrayMessage?.contacts)) {
    return inner.contactsArrayMessage.contacts.map(buildContactCardItem)
  }
  return undefined
}

function getMediaType(message: any): string | null {
  const inner = unwrapMessage(message)
  if (!inner) return null
  if (inner.imageMessage) return 'image'
  if (inner.videoMessage) return 'video'
  if (inner.audioMessage) return inner.audioMessage.ptt ? 'audio_ptt' : 'audio'
  if (inner.documentMessage) return 'document'
  if (inner.stickerMessage) return 'sticker'
  return null
}

function mapAckStatus(ack: any, fromMe: boolean): 'pending' | 'sent' | 'delivered' | 'read' | 'failed' {
  if (!fromMe) return 'delivered'
  if (typeof ack === 'string') {
    const s = ack.toUpperCase()
    if (s.includes('ERROR') || s.includes('FAIL')) return 'failed'
    if (s.includes('READ') || s.includes('PLAYED')) return 'read'
    if (s.includes('DELIVERY')) return 'delivered'
    if (s.includes('PENDING')) return 'pending'
    return 'sent'
  }
  const n = Number(ack)
  if (n === 0) return 'failed'
  if (n === 1) return 'pending'
  if (n === 2) return 'sent'
  if (n === 3) return 'delivered'
  if (n >= 4) return 'read'
  return 'sent'
}

function resolveHighestAckStatus(raw: any, fromMe: boolean): 'pending' | 'sent' | 'delivered' | 'read' | 'failed' {
  if (!fromMe) return 'delivered'
  const rank = { failed: 0, pending: 0, sent: 1, delivered: 2, read: 3 }
  let best: 'pending' | 'sent' | 'delivered' | 'read' | 'failed' = 'sent'

  const candidates: any[] = []
  if (raw?.status !== undefined && raw?.status !== null) candidates.push(raw.status)
  if (Array.isArray(raw?.MessageUpdate)) {
    for (const u of raw.MessageUpdate) {
      if (u?.status !== undefined && u?.status !== null) candidates.push(u.status)
    }
  }

  for (const c of candidates) {
    const mapped = mapAckStatus(c, true)
    if (rank[mapped] > rank[best]) best = mapped
  }
  return best
}

function parseEvoMessage(raw: any) {
  const key = raw?.key || {}
  const msgContent = raw?.message || raw
  const fromMe = Boolean(key.fromMe)
  const numTs = toUnixSeconds(raw?.messageTimestamp || raw?.createdAt) || Math.floor(Date.now() / 1000)
  const inner = unwrapMessage(msgContent)
  const contextInfo =
    raw?.contextInfo ||
    inner?.extendedTextMessage?.contextInfo ||
    inner?.imageMessage?.contextInfo ||
    inner?.videoMessage?.contextInfo ||
    inner?.audioMessage?.contextInfo ||
    inner?.documentMessage?.contextInfo

  let replyTo: WhatsAppReplyInfo | null = null
  if (contextInfo?.quotedMessage) {
    const p = contextInfo.participant
    replyTo = {
      id: contextInfo.stanzaId || undefined,
      text: extractText(contextInfo.quotedMessage) || '[Mensagem citada]',
      senderName: p ? g.evoContacts[p]?.name || p.split('@')[0] : undefined,
    }
  }

  const rawJid = key.remoteJid || raw?.remoteJid || ''
  const canonicalId = toCanonicalChatId(rawJid, key.remoteJidAlt)

  return {
    id: key.id || raw?.id || `msg-${numTs}-${Math.random().toString(36).slice(2, 7)}`,
    chatId: canonicalId,
    sender: (fromMe ? 'me' : 'client') as 'me' | 'client',
    text: extractText(msgContent),
    mediaType: getMediaType(msgContent),
    fileName: inner?.documentMessage?.fileName || null,
    contactCard: extractContactCards(msgContent),
    replyTo,
    timestamp: formatTime(numTs),
    _ts: numTs,
    status: resolveHighestAckStatus(raw, fromMe),
  }
}

// ─── Instância & Conexão ──────────────────────────────────────────────────────
async function ensureWebhookConfigured() {
  if (g.evoWebhookConfigured) return
  if (!PUBLIC_APP_URL.startsWith('https://')) return
  try {
    await evoFetch(`/webhook/set/${getCurrentInstanceName()}`, {
      method: 'POST',
      body: JSON.stringify({
        webhook: {
          enabled: true,
          url: `${PUBLIC_APP_URL}/api/whatsapp/webhook`,
          webhookByEvents: false,
          webhookBase64: false,
          events: [
            'QRCODE_UPDATED',
            'CONNECTION_UPDATE',
            'MESSAGES_UPSERT',
            'MESSAGES_UPDATE',
            'MESSAGES_DELETE',
            'PRESENCE_UPDATE',
            'CHATS_UPSERT',
            'CHATS_UPDATE',
            'CONTACTS_UPSERT',
            'LABELS_EDIT',
            'LABELS_ASSOCIATION',
          ],
        },
      }),
    })
    g.evoWebhookConfigured = true
  } catch {}
}

function renderRoundedBlackQrDataUrl(qrText: string): string {
  const qr = QRCode.create(qrText, { errorCorrectionLevel: 'M' })
  const size = qr.modules.size
  const data = qr.modules.data
  const margin = 2
  const viewSize = size + margin * 2

  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) ||
    (r < 7 && c >= size - 7) ||
    (r >= size - 7 && c < 7)

  const rects: string[] = []
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c)) continue
      if (data[r * size + c]) {
        const hasRight = c + 1 < size && !isFinder(r, c + 1) && !!data[r * size + (c + 1)]
        const hasDown = r + 1 < size && !isFinder(r + 1, c) && !!data[(r + 1) * size + c]
        const w = hasRight ? 1.08 : 0.94
        const h = hasDown ? 1.08 : 0.94
        const x = c + margin + (hasRight ? 0 : 0.03)
        const y = r + margin + (hasDown ? 0 : 0.03)
        rects.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.34" fill="#000000"/>`)
      }
    }
  }

  const drawEye = (ox: number, oy: number) =>
    `<rect x="${ox + margin + 0.5}" y="${oy + margin + 0.5}" width="6" height="6" rx="1.6" fill="none" stroke="#000000" stroke-width="1"/>` +
    `<rect x="${ox + margin + 2}" y="${oy + margin + 2}" width="3" height="3" rx="0.85" fill="#000000"/>`

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="geometricPrecision">` +
    `<rect width="${viewSize}" height="${viewSize}" fill="#ffffff"/>` +
    drawEye(0, 0) +
    drawEye(size - 7, 0) +
    drawEye(0, size - 7) +
    rects.join('') +
    `</svg>`

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export async function startConnection(): Promise<void> {
  // 1. Verificar estado atual da instância
  const stateRes = await evoFetch(`/instance/connectionState/${getCurrentInstanceName()}`)
  const state = stateRes.data?.instance?.state || stateRes.data?.state

  if (stateRes.ok && state === 'open') {
    g.evoStatus = 'connected'
    g.evoQR = null
    await refreshInstanceProfile()
    void ensureWebhookConfigured()
    return
  }

  // 2. Se não existe (404), criar instância
  if (stateRes.status === 404 || !stateRes.ok) {
    const createBody: any = {
      instanceName: getCurrentInstanceName(),
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
      syncFullHistory: true,
      groupsIgnore: false,
    }
    if (PUBLIC_APP_URL.startsWith('https://')) {
      createBody.webhook = {
        url: `${PUBLIC_APP_URL}/api/whatsapp/webhook`,
        byEvents: false,
        base64: false,
        events: [
          'QRCODE_UPDATED',
          'CONNECTION_UPDATE',
          'MESSAGES_UPSERT',
          'MESSAGES_UPDATE',
          'PRESENCE_UPDATE',
          'CHATS_UPSERT',
          'CHATS_UPDATE',
          'CONTACTS_UPSERT',
        ],
      }
    }
    const created = await evoFetch('/instance/create', {
      method: 'POST',
      body: JSON.stringify(createBody),
    })
    const qrBase64 = created.data?.qrcode?.base64
    const qrCodeStr = created.data?.qrcode?.code
    if (qrCodeStr) {
      g.evoQR = renderRoundedBlackQrDataUrl(qrCodeStr)
    } else if (qrBase64) {
      g.evoQR = qrBase64.startsWith('data:') ? qrBase64 : `data:image/png;base64,${qrBase64}`
    }
    g.evoStatus = 'connecting'
    return
  }

  // 3. Instância existe mas não está conectada: pedir novo QR Code
  const connRes = await evoFetch(`/instance/connect/${getCurrentInstanceName()}`)
  const qrBase64 = connRes.data?.base64
  const qrCodeStr = connRes.data?.code
  if (qrCodeStr) {
    g.evoQR = renderRoundedBlackQrDataUrl(qrCodeStr)
  } else if (qrBase64) {
    g.evoQR = qrBase64.startsWith('data:') ? qrBase64 : `data:image/png;base64,${qrBase64}`
  }
  g.evoStatus = 'connecting'
  void ensureWebhookConfigured()
}

async function refreshInstanceProfile() {
  try {
    const instName = getCurrentInstanceName()
    const res = await evoFetch(`/instance/fetchInstances?instanceName=${instName}`)
    const inst = Array.isArray(res.data) ? res.data[0] : res.data?.value?.[0]
    if (inst) {
      const ownerNum = (inst.ownerJid || inst.number || '').split('@')[0].split(':')[0]
      g.evoProfile = {
        name: inst.profileName || inst.name || 'WhatsApp',
        number: ownerNum ? `+${ownerNum}` : 'Conectado',
        connectedAt: new Date().toLocaleDateString('pt-BR'),
      }
      void syncConnectionStatusToDb(instName, 'connected', {
        name: g.evoProfile.name,
        number: ownerNum || undefined,
      })
    }
  } catch {}
}

export async function getStatusAsync() {
  try {
    const stateRes = await evoFetch(`/instance/connectionState/${getCurrentInstanceName()}`, {}, 5000)
    const state = stateRes.data?.instance?.state || stateRes.data?.state
    if (stateRes.ok && state === 'open') {
      g.evoStatus = 'connected'
      g.evoQR = null
      if (!g.evoProfile) await refreshInstanceProfile()
      void ensureWebhookConfigured()
    } else if (state === 'connecting') {
      g.evoStatus = 'connecting'
    } else if (stateRes.status === 404 || state === 'close') {
      g.evoStatus = 'disconnected'
    }
  } catch {}
  return getStatus()
}

export function getStatus() {
  const unreadTotal = (g.evoChats || []).reduce(
    (acc: number, c: any) => acc + (!c.archived ? c.unreadCount || 0 : 0),
    0
  )
  return {
    status: g.evoStatus,
    rawStatus: g.evoStatus,
    qr: g.evoQR,
    profile: g.evoProfile,
    unreadTotal,
    hasCachedChats: g.evoChats.length > 0,
  }
}

export async function disconnectSocket() {
  try {
    await evoFetch(`/instance/logout/${getCurrentInstanceName()}`, { method: 'DELETE' })
  } catch {}
  g.evoStatus = 'disconnected'
  g.evoQR = null
  g.evoProfile = null
  g.evoChats = []
  g.evoMessages = {}
  g.evoOnlineUntil = {}
}

// ─── Chats, Contatos & Mensagens ──────────────────────────────────────────────
const PIC_NEGATIVE_CACHE_MS = 6 * 60 * 60 * 1000

function normPhoneSuffix(raw?: string | null): string {
  const digits = (raw || '').replace(/\D/g, '')
  if (digits.length < 8) return ''
  return digits.slice(-8)
}

function resolveBestContactName(
  canonicalId: string,
  rawId?: string,
  extraVerified?: string,
  extraPush?: string
): string {
  const linked = Array.from(new Set([canonicalId, ...(rawId ? [rawId] : []), ...getAllLinkedJids(canonicalId)]))
  const isGrp = canonicalId.endsWith('@g.us')

  // 1. crm_name (salvo no WhatsApp CRM ou cruzado com Clientes/Leads por telefone)
  for (const j of linked) {
    const crm = g.evoContacts[j]?.crmName?.trim()
    if (crm) return crm
  }
  if (!isGrp) {
    for (const j of linked) {
      if (j.endsWith('@s.whatsapp.net')) {
        const suffix = normPhoneSuffix(j.split('@')[0])
        if (suffix && g.evoCrmDirectory[suffix]) return g.evoCrmDirectory[suffix]
      }
    }
  }

  // 2. verifiedName (quando explicitamente disponível)
  for (const j of linked) {
    const ver = g.evoContacts[j]?.verifiedName?.trim()
    if (ver) return ver
  }
  if (extraVerified?.trim()) return extraVerified.trim()

  // 3. pushName (não-numérico preferido)
  const pushCandidates = [
    ...linked.map((j) => g.evoContacts[j]?.pushName),
    ...linked.map((j) => g.evoContacts[j]?.name),
    extraPush,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0)

  const nonNumericPush = pushCandidates.find((v) => !/^\d+$/.test(v.trim()))
  if (nonNumericPush) return nonNumericPush.trim()
  if (pushCandidates[0]) return pushCandidates[0].trim()

  // 4. Telefone / identificador formatado
  return isGrp ? 'Grupo' : canonicalId.split('@')[0]
}

async function fetchProfilePictureForLinkedJids(inst: string, canonicalId: string): Promise<string | null> {
  const now = Date.now()
  const jids = getAllLinkedJids(canonicalId)
  // Tentar @s.whatsapp.net primeiro, depois @lid
  const ordered = [
    ...jids.filter((j) => j.endsWith('@s.whatsapp.net')),
    ...jids.filter((j) => !j.endsWith('@s.whatsapp.net')),
  ]
  for (const jid of ordered) {
    if ((g.evoPicMissingUntil[jid] || 0) > now) continue
    const pRes = await evoFetch(
      `/chat/fetchProfilePictureUrl/${inst}`,
      { method: 'POST', body: JSON.stringify({ number: jid }) },
      4000
    ).catch(() => ({ ok: false, data: null }))
    const pic = pRes?.data?.profilePictureUrl || pRes?.data?.picture || pRes?.data?.url
    if (pic && typeof pic === 'string') {
      delete g.evoPicMissingUntil[jid]
      return pic
    }
    if (pRes.ok) {
      // Cache negativo de 6h apenas quando a API confirmou ausência/privacidade
      g.evoPicMissingUntil[jid] = now + PIC_NEGATIVE_CACHE_MS
    }
  }
  return null
}

function decorateChats(rawChats: any[]): any[] {
  const meta = loadMetaStore()
  const now = Date.now()
  return rawChats
    .filter((c) => !meta.deleted?.includes(c.id))
    .map((c) => {
      const clearedTs = meta.clearedAt?.[c.id] || 0
      const wasCleared = clearedTs > 0 && (c._ts || 0) <= clearedTs
      const listNames: string[] = []
      for (const [lname, members] of Object.entries(meta.lists || {})) {
        if (Array.isArray(members) && members.includes(c.id)) listNames.push(lname)
      }
      const linkedJids = getAllLinkedJids(c.id)
      const removedSet = new Set<string>()
      const localAddedLabels: string[] = []
      for (const lj of linkedJids) {
        for (const rId of meta.removedChatLabels?.[lj] || []) removedSet.add(String(rId))
        for (const aId of meta.chatLabels?.[lj] || []) localAddedLabels.push(String(aId))
      }
      const chatLabelIds = Array.from(
        new Set<string>([
          ...(Array.isArray(c.labels) ? c.labels.map(String) : []),
          ...localAddedLabels,
        ])
      ).filter((id) => !removedSet.has(id))
      return {
        ...c,
        lastMessage: wasCleared ? '' : c.lastMessage,
        name: resolveBestContactName(c.id, undefined, undefined, c.name),
        avatar:
          getAllLinkedJids(c.id).map((j) => g.evoContacts[j]?.avatar).find(Boolean) ||
          c.avatar ||
          null,
        online: !c.isGroup && Boolean(g.evoOnlineUntil[c.id] && g.evoOnlineUntil[c.id] > now),
        isFavorite: meta.favorites.includes(c.id),
        lists: listNames,
        labels: chatLabelIds,
        isBlocked: meta.blocked.includes(c.id),
        archived: Boolean(c.archived || meta.archived?.includes(c.id)),
        muted: Boolean(meta.mutedUntil?.[c.id] && meta.mutedUntil[c.id] > now),
        muteEndTime: meta.mutedUntil?.[c.id] || 0,
      }
    })
    .sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
      if (pinDiff !== 0) return pinDiff
      return (b._ts || 0) - (a._ts || 0)
    })
}

export async function fetchChatsFromEvolution(
  force = false,
  opts?: { throwOnFailure?: boolean; awaitPersistence?: boolean }
): Promise<any[]> {
  if (!force && g.evoChats.length > 0 && Date.now() - g.evoLastFetchChatsAt < 3000) {
    return decorateChats(g.evoChats)
  }
  if (!force && g.evoInFlightFetchChats) {
    return g.evoInFlightFetchChats
  }

  const run = (async () => {
    const inst = getCurrentInstanceName()

    // 0. Hidratar estado persistido do Supabase (contatos, @lid, CRM, archived, readAt)
    const dbStates = await loadPersistedChatStatesFromDb(inst)
    g.evoCrmDirectory = dbStates.crmDirectoryByPhone || {}
    for (const [lid, phoneJid] of Object.entries(dbStates.lidToPhone)) {
      linkAltJid(lid, phoneJid)
    }
    for (const [jid, info] of Object.entries(dbStates.contactsMap)) {
      const cur = g.evoContacts[jid]
      g.evoContacts[jid] = {
        name: info.crmName || cur?.crmName || info.pushName || info.name || cur?.name || '',
        crmName: info.crmName || cur?.crmName,
        verifiedName: cur?.verifiedName,
        pushName: info.pushName || cur?.pushName,
        avatar: info.avatar || cur?.avatar,
      }
    }
    for (const [jid, rAt] of Object.entries(dbStates.readAtMap)) {
      if ((g.evoReadAt[jid] || 0) < rAt) g.evoReadAt[jid] = rAt
    }
    const deletedFromDb = Object.keys(dbStates.deletedMap || {})
    if (deletedFromDb.length > 0) {
      const meta = loadMetaStore()
      let changed = false
      for (const delJid of deletedFromDb) {
        for (const jid of getAllLinkedJids(delJid)) {
          if (!meta.deleted.includes(jid)) {
            meta.deleted.push(jid)
            changed = true
          }
        }
      }
      if (changed) saveMetaStore(meta)
    }

    // 1. Buscar chats, grupos, mensagens recentes, etiquetas e catálogo de contatos (cache 60s)
    const shouldRefreshContacts = force || !g.evoLastContactsSyncAt || Date.now() - g.evoLastContactsSyncAt > 60000
    const [chatsRes, groupsRes, recentMsgsRes, labelsRes, allContactsRes] = await Promise.all([
      evoFetch(`/chat/findChats/${inst}`, { method: 'POST', body: JSON.stringify({}) }, 15000),
      evoFetch(`/group/fetchAllGroups/${inst}?getParticipants=false`, {}, 15000).catch(() => ({ ok: false, data: null })),
      evoFetch(`/chat/findMessages/${inst}`, { method: 'POST', body: JSON.stringify({ page: 1, limit: 250 }) }, 12000).catch(() => ({ ok: false, data: null })),
      evoFetch(`/label/findLabels/${inst}`, {}, 10000).catch(() => ({ ok: false, data: null })),
      shouldRefreshContacts
        ? evoFetch(`/chat/findContacts/${inst}`, { method: 'POST', body: JSON.stringify({}) }, 15000).catch(() => ({ ok: false, data: null }))
        : Promise.resolve({ ok: false, data: null }),
    ])

    if (!chatsRes.ok && (opts?.throwOnFailure || force)) {
      const errDetail =
        (typeof chatsRes.data?.message === 'string' && chatsRes.data.message) ||
        (typeof chatsRes.data?.error === 'string' && chatsRes.data.error) ||
        `HTTP ${chatsRes.status || 502}`
      throw new Error(`Falha ao buscar conversas na Evolution API: ${errDetail}`)
    }

    if (Array.isArray(allContactsRes?.data)) {
      g.evoLastContactsSyncAt = Date.now()
      for (const ct of allContactsRes.data) {
        const jid = ct?.remoteJid || ct?.id
        if (!jid || typeof jid !== 'string' || !jid.includes('@')) continue
        const verified = ct.verifiedName || ''
        const push = ct.pushName || ct.notify || ct.businessName || ct.name || ''
        const cur = g.evoContacts[jid]
        if (verified || push || ct.profilePicUrl) {
          g.evoContacts[jid] = {
            ...cur,
            name: cur?.crmName || verified || (cur?.name && !/^\d+$/.test(cur.name) ? cur.name : push) || cur?.name || '',
            verifiedName: verified || cur?.verifiedName,
            pushName: (push && !/^\d+$/.test(push)) ? push : cur?.pushName,
            avatar: ct.profilePicUrl || cur?.avatar,
          }
        }
      }
    }

  if (Array.isArray(groupsRes?.data)) {
    for (const grp of groupsRes.data) {
      if (grp?.id && grp?.subject) {
        g.evoContacts[grp.id] = {
          name: grp.subject,
          avatar: grp.pictureUrl || g.evoContacts[grp.id]?.avatar,
        }
      }
    }
  }

  // Sincronizar etiquetas oficiais do WhatsApp Business (e associações se vierem no payload)
  const labelAssocsByChat: Record<string, string[]> = {}
  const rawLabelsPayload = Array.isArray(labelsRes?.data)
    ? labelsRes.data
    : Array.isArray(labelsRes?.data?.labels)
    ? labelsRes.data.labels
    : []
  if (rawLabelsPayload.length > 0) {
    const meta = loadMetaStore()
    const evoLabels: WhatsAppLabel[] = rawLabelsPayload
      .filter((l: any) => l?.id && l?.name)
      .map((l: any, idx: number) => {
        const lid = String(l.id)
        const chatRefs = Array.isArray(l.chats)
          ? l.chats
          : Array.isArray(l.chatIds)
          ? l.chatIds
          : Array.isArray(l.associations)
          ? l.associations
          : []
        for (const ref of chatRefs) {
          const rJid =
            typeof ref === 'string'
              ? ref
              : ref?.chatId || ref?.remoteJid || ref?.jid || ref?.id || ''
          if (rJid) {
            if (!labelAssocsByChat[rJid]) labelAssocsByChat[rJid] = []
            if (!labelAssocsByChat[rJid].includes(lid)) labelAssocsByChat[rJid].push(lid)
          }
        }
        return {
          id: lid,
          name: String(l.name),
          color: resolveLabelColor(l.color ?? l.predefinedId, idx),
          predefinedId: l.predefinedId ? String(l.predefinedId) : undefined,
        }
      })
    if (evoLabels.length > 0) {
      const existingCustom = (meta.labels || []).filter(
        (local) => !evoLabels.some((ev) => ev.id === local.id || ev.name.toLowerCase() === local.name.toLowerCase())
      )
      meta.labels = [...evoLabels, ...existingCustom]
      saveMetaStore(meta)
    }
  }

  const baseChats: any[] = Array.isArray(chatsRes.data) ? [...chatsRes.data] : []
  const seenRawIds = new Set(
    baseChats
      .map((c: any) => c.remoteJid || c.jid || (typeof c.id === 'string' && c.id.includes('@') ? c.id : ''))
      .filter(Boolean)
  )

  // Resgatar conversas presentes em mensagens recentes que ainda não vieram no findChats
  const recentRecords = Array.isArray(recentMsgsRes?.data?.messages?.records)
    ? recentMsgsRes.data.messages.records
    : Array.isArray(recentMsgsRes?.data)
    ? recentMsgsRes.data
    : []
  for (const m of recentRecords) {
    const rJid = m?.key?.remoteJid
    if (!rJid || (!rJid.endsWith('@s.whatsapp.net') && !rJid.endsWith('@g.us') && !rJid.endsWith('@lid'))) {
      continue
    }
    if (m.key?.remoteJidAlt) linkAltJid(rJid, m.key.remoteJidAlt)
    if (!seenRawIds.has(rJid)) {
      seenRawIds.add(rJid)
      baseChats.push({
        remoteJid: rJid,
        pushName: !m.key?.fromMe ? m.pushName : undefined,
        lastMessage: m,
        conversationTimestamp: m.messageTimestamp,
      })
    }
  }

  const rawChats = baseChats

  // 2. Buscar nomes reais dos contatos na Evolution API (um por chat faltante em lotes de 8)
  const missingContactIds = rawChats
    .map((c: any) => c.remoteJid || c.jid || (typeof c.id === 'string' && c.id.includes('@') ? c.id : ''))
    .filter((id: string) => id && !id.endsWith('@g.us') && !g.evoContacts[id]?.name)
    .slice(0, 120)

  if (missingContactIds.length > 0) {
    for (let i = 0; i < missingContactIds.length; i += 8) {
      const batch = missingContactIds.slice(i, i + 8)
      await Promise.allSettled(
        batch.map(async (jid: string) => {
          try {
            const cRes = await evoFetch(
              `/chat/findContacts/${getCurrentInstanceName()}`,
              { method: 'POST', body: JSON.stringify({ where: { remoteJid: jid } }) },
              5000
            )
            const first = Array.isArray(cRes.data) ? cRes.data[0] : null
            if (first) {
              const resolvedName =
                first.name ||
                first.verifiedName ||
                first.pushName ||
                first.notify ||
                first.businessName
              if (resolvedName || first.profilePicUrl) {
                const existingName = g.evoContacts[jid]?.name
                const bestName =
                  resolvedName ||
                  (existingName && !/^\d+$/.test(existingName) ? existingName : '')
                g.evoContacts[jid] = {
                  name: bestName,
                  avatar: first.profilePicUrl || g.evoContacts[jid]?.avatar,
                }
              }
            }
          } catch {}
        })
      )
    }
  }

  if (rawChats.length > 0) {
    // Passada prévia para mapear todos os pares @lid <-> @s.whatsapp.net antes de unificar
    for (const c of rawChats) {
      const rId = c.remoteJid || c.jid || (typeof c.id === 'string' && c.id.includes('@') ? c.id : '')
      const aId = c.lastMessage?.key?.remoteJidAlt
      if (rId && aId) linkAltJid(rId, aId)
    }

    // Resolver @lid que vieram sem remoteJidAlt no findChats consultando suas mensagens recentes
    const nowProbe = Date.now()
    if (!g.evoLidProbeAt) g.evoLidProbeAt = {}
    const unresolvedLids = Array.from(
      new Set(
        rawChats
          .map((c: any) => c.remoteJid || c.jid || (typeof c.id === 'string' && c.id.includes('@') ? c.id : ''))
          .filter(
            (id: string) =>
              id.endsWith('@lid') &&
              !g.evoLidToPhone[id] &&
              (force || !g.evoLidProbeAt[id] || nowProbe - g.evoLidProbeAt[id] > 10 * 60 * 1000)
          )
      )
    ).slice(0, 30)

    if (unresolvedLids.length > 0) {
      for (let i = 0; i < unresolvedLids.length; i += 8) {
        const batch = unresolvedLids.slice(i, i + 8)
        await Promise.allSettled(
          batch.map(async (lid) => {
            g.evoLidProbeAt[lid] = Date.now()
            try {
              const mRes = await evoFetch(
                `/chat/findMessages/${inst}`,
                {
                  method: 'POST',
                  body: JSON.stringify({ where: { key: { remoteJid: lid } }, page: 1, limit: 15 }),
                },
                5000
              )
              const recs =
                mRes.data?.messages?.records ||
                mRes.data?.records ||
                (Array.isArray(mRes.data) ? mRes.data : [])
              for (const rec of recs) {
                if (rec?.key?.remoteJidAlt) {
                  linkAltJid(lid, rec.key.remoteJidAlt)
                  break
                }
              }
            } catch {}
          })
        )
      }
    }

    const unifiedMap = new Map<string, any>()
    for (const c of rawChats) {
      const rawId = c.remoteJid || c.jid || (typeof c.id === 'string' && c.id.includes('@') ? c.id : '')
      if (!rawId.endsWith('@s.whatsapp.net') && !rawId.endsWith('@g.us') && !rawId.endsWith('@lid')) {
        continue
      }
      const altId = c.lastMessage?.key?.remoteJidAlt
      const id = toCanonicalChatId(rawId, altId)
      const isGrp = id.endsWith('@g.us')
      // NUNCA usar c.updatedAt como fallback (updatedAt é a data de sync do banco, não da conversa)
      const ts = toUnixSeconds(
        c.lastMessage?.messageTimestamp || c.conversationTimestamp
      )
      const lastMsgText = c.lastMessage ? extractText(c.lastMessage.message || c.lastMessage) : ''
      const lastFromMe = Boolean(c.lastMessage?.key?.fromMe)
      const msgPushName = !lastFromMe
        ? c.lastMessage?.verifiedBizName || c.lastMessage?.pushName
        : undefined
      const resolvedName = resolveBestContactName(
        id,
        rawId,
        c.verifiedName || (!lastFromMe ? c.lastMessage?.verifiedBizName : undefined),
        c.pushName || msgPushName || c.name
      )

      const candidateAvatar =
        c.profilePicUrl ||
        getAllLinkedJids(id).map((j) => g.evoContacts[j]?.avatar).find(Boolean) ||
        g.evoContacts[rawId]?.avatar ||
        null

      const prevInMem = g.evoChats.find((ch) => ch.id === id)
      const metaStore = loadMetaStore()
      const persistedArchived =
        c.archived !== undefined
          ? Boolean(c.archived)
          : dbStates.archivedMap[id] ??
            dbStates.archivedMap[rawId] ??
            prevInMem?.archived ??
            metaStore.archived?.includes(id) ??
            false
      const readAt = Math.max(
        metaStore.readAt[id] || 0,
        metaStore.readAt[rawId] || 0,
        g.evoReadAt[id] || 0,
        g.evoReadAt[rawId] || 0
      )
      const wasReadLocally = readAt > 0 && ts <= readAt
      const evoUnread =
        typeof c.unreadCount === 'number' && c.unreadCount >= 0 ? c.unreadCount : undefined
      if (evoUnread !== undefined) {
        g.evoLastRawEvoUnread[rawId] = evoUnread
      }
      let preservedUnread = 0
      if (wasReadLocally) {
        preservedUnread = 0
        if (evoUnread !== undefined && metaStore.unreadBase[rawId] !== evoUnread) {
          metaStore.unreadBase[rawId] = evoUnread
          g.evoUnreadBase[rawId] = evoUnread
          saveMetaStore(metaStore)
        }
      } else if (readAt > 0 && ts > readAt) {
        const base =
          metaStore.unreadBase[rawId] ??
          metaStore.unreadBase[id] ??
          g.evoUnreadBase[rawId] ??
          g.evoUnreadBase[id] ??
          0
        const newerInMem = (g.evoMessages[id] || []).filter(
          (m) => m.sender === 'client' && (m._ts || 0) > readAt
        ).length
        let deltaFromEvo = 0
        if (evoUnread !== undefined) {
          if (evoUnread >= base) {
            deltaFromEvo = evoUnread - base
          } else {
            // Evolution zerou o banco interno quando marcou como lido; usar evoUnread direto
            metaStore.unreadBase[rawId] = 0
            g.evoUnreadBase[rawId] = 0
            saveMetaStore(metaStore)
            deltaFromEvo = evoUnread
          }
        }
        preservedUnread = Math.max(
          deltaFromEvo,
          newerInMem,
          prevInMem && prevInMem.unreadCount > 0 ? prevInMem.unreadCount : lastFromMe ? 0 : 1
        )
      } else {
        preservedUnread =
          evoUnread !== undefined && evoUnread > 0
            ? evoUnread
            : prevInMem && prevInMem.unreadCount > 0 && ts >= (prevInMem._ts || 0)
            ? prevInMem.unreadCount
            : evoUnread ?? 0
      }

      const prev = unifiedMap.get(id)
      if (!prev) {
        unifiedMap.set(id, {
          id,
          name: resolvedName,
          number: id.split('@')[0],
          avatar: candidateAvatar,
          lastMessage: lastMsgText,
          lastMessageStatus: lastFromMe ? resolveHighestAckStatus(c.lastMessage, true) : undefined,
          lastMessageFromMe: lastFromMe,
          timestamp: ts ? formatChatTimestamp(ts) : '',
          unreadCount: preservedUnread,
          _rawEvoUnread: evoUnread ?? 0,
          online: false,
          isGroup: isGrp,
          archived: persistedArchived,
          pinned: Boolean(c.pinned ?? prevInMem?.pinned),
          labels: Array.from(
            new Set<string>([
              ...(prevInMem?.labels || []),
              ...extractLabelIds(c.labels),
              ...(labelAssocsByChat[id] || []),
              ...(labelAssocsByChat[rawId] || []),
            ])
          ),
          muteEndTime: 0,
          _ts: ts,
        })
      } else {
        // Mescla duplicado (@lid + @s.whatsapp.net): mantém melhor nome, foto e mensagem mais recente
        const keepNewMsg = ts >= (prev._ts || 0)
        const isPrevNumeric = /^\d+$/.test(prev.name || '')
        const isNewNumeric = /^\d+$/.test(resolvedName || '')
        const bestName = !isPrevNumeric ? prev.name : !isNewNumeric ? resolvedName : prev.name
        unifiedMap.set(id, {
          ...prev,
          name: bestName,
          avatar: prev.avatar || candidateAvatar,
          lastMessage: keepNewMsg && lastMsgText ? lastMsgText : prev.lastMessage,
          lastMessageStatus: keepNewMsg
            ? lastFromMe
              ? resolveHighestAckStatus(c.lastMessage, true)
              : undefined
            : prev.lastMessageStatus,
          lastMessageFromMe: keepNewMsg ? lastFromMe : prev.lastMessageFromMe,
          timestamp: keepNewMsg && ts ? formatChatTimestamp(ts) : prev.timestamp,
          unreadCount: Math.max(prev.unreadCount || 0, preservedUnread),
          _rawEvoUnread: Math.max(prev._rawEvoUnread || 0, evoUnread ?? 0),
          archived: c.archived !== undefined ? Boolean(c.archived) : prev.archived || persistedArchived,
          pinned: prev.pinned || Boolean(c.pinned),
          _ts: Math.max(prev._ts || 0, ts),
        })
      }
    }

    g.evoChats = Array.from(unifiedMap.values())
    g.evoLastFetchChatsAt = Date.now()

    // Buscar fotos faltantes em todos os JIDs vinculados (com cache negativo de 6h), persistir no Supabase e emitir chats_update
    const persistTask = (async () => {
      try {
        const ctx = await getConnectionContextByInstance(inst)
        const missingPics = g.evoChats.filter((ch) => !ch.avatar).slice(0, 20)
        let foundNewPhotos = false
        if (missingPics.length > 0) {
          await Promise.allSettled(
            missingPics.map(async (ch) => {
              const pic = await fetchProfilePictureForLinkedJids(inst, ch.id)
              if (pic) {
                ch.avatar = pic
                g.evoContacts[ch.id] = { ...g.evoContacts[ch.id], avatar: pic }
                foundNewPhotos = true
              }
            })
          )
        }
        if (ctx) {
          for (const ch of g.evoChats.slice(0, 80)) {
            const alt = g.evoPhoneToLid[ch.id] || null
            const linkedPush =
              getAllLinkedJids(ch.id).map((j) => g.evoContacts[j]?.pushName).find(Boolean) ||
              (!/^\d+$/.test(ch.name) ? ch.name : null)
            await resolveOrUpsertContactAndChat(ctx, {
              rawJid: ch.id,
              altJid: alt,
              pushName: linkedPush,
              avatarUrl: ch.avatar || null,
              isGroup: ch.isGroup,
            })
            if (typeof ch.archived === 'boolean' && dbStates.archivedMap[ch.id] !== ch.archived) {
              await updateChatArchiveInDb(inst, ch.id, ch.archived)
            }
          }
          const labelsToPersist = getLabels()
          if (labelsToPersist.length > 0) {
            await persistLabelsToDb(inst, labelsToPersist)
          }
        }
        if (foundNewPhotos && !opts?.awaitPersistence) {
          g.evoEmitter.emit('chats_update')
        }
      } catch (err) {
        if (opts?.awaitPersistence) {
          console.error('[WhatsApp sync] Erro ao persistir dados no Supabase:', err)
        }
      }
    })()

    if (opts?.awaitPersistence) {
      await persistTask
    } else {
      void persistTask
    }
  }

  return decorateChats(g.evoChats)
  })()

  g.evoInFlightFetchChats = run
  try {
    return await run
  } finally {
    g.evoInFlightFetchChats = null
  }
}

export function getChats() {
  return decorateChats(g.evoChats)
}

export function getContacts() {
  return Object.entries(g.evoContacts).map(([id, info]) => ({
    id,
    name: info.name,
    number: id.split('@')[0],
    avatar: info.avatar || null,
    isGroup: id.endsWith('@g.us'),
  }))
}

function detectRevokeProtocolInfo(item: any): {
  targetId: string
  fromMe: boolean
  ts: number
} | null {
  const inner = unwrapMessage(item?.message || item)
  const proto = inner?.protocolMessage
  const isProtoRevoke =
    proto &&
    (proto.type === 0 || proto.type === 'REVOKE' || proto.type === 'MESSAGE_REVOKE') &&
    proto.key?.id
  if (isProtoRevoke) {
    return {
      targetId: String(proto.key.id),
      fromMe: Boolean(proto.key.fromMe ?? item?.key?.fromMe),
      ts: toUnixSeconds(item?.messageTimestamp),
    }
  }
  const stub = item?.messageStubType
  if ((stub === 'REVOKE' || stub === 1 || stub === 68) && item?.key?.id) {
    return {
      targetId: String(item.key.id),
      fromMe: Boolean(item.key.fromMe),
      ts: toUnixSeconds(item?.messageTimestamp),
    }
  }
  return null
}

function classifyEvolutionDeleteScope(item: any): 'everyone' | 'local' | 'provider' {
  const protoType = item?.protocolMessage?.type ?? item?.message?.protocolMessage?.type
  if (
    protoType === 0 ||
    protoType === 'REVOKE' ||
    protoType === 'MESSAGE_REVOKE' ||
    item?.type === 'REVOKE' ||
    item?.deleteType === 'everyone' ||
    item?.forEveryone === true
  ) {
    return 'everyone'
  }
  if (
    item?.deleteForMe === true ||
    item?.deleteType === 'local' ||
    item?.scope === 'local'
  ) {
    return 'local'
  }
  // Evolution API v2.3.8 frequentemente envia apenas { id, remoteJid, fromMe } sem distinguir local vs para todos
  return 'provider'
}

function buildDeletedPlaceholderMessage(
  base: Partial<WhatsAppMessage> & { id: string; chatId: string },
  scope: WhatsAppDeletedScope,
  deletedAt?: string
): WhatsAppMessage {
  const ts = base._ts || Math.floor(Date.now() / 1000)
  return {
    id: base.id,
    chatId: base.chatId,
    sender: base.sender || 'client',
    text: '',
    timestamp: base.timestamp || formatTime(ts),
    _ts: ts,
    status: base.status || 'delivered',
    deleted: true,
    deletedScope: scope,
    deletedAt: deletedAt || new Date().toISOString(),
    mediaType: null,
    mediaUrl: null,
    fileName: null,
    contactCard: undefined,
    replyTo: null,
  }
}

function getDeletedPreviewLabel(scope: WhatsAppDeletedScope, sender: 'me' | 'client'): string {
  if (scope === 'everyone') {
    return sender === 'me' ? 'Você apagou esta mensagem' : 'Esta mensagem foi apagada'
  }
  if (scope === 'local') return 'Mensagem removida deste dispositivo'
  return 'Mensagem excluída'
}

function applyDeletedStateToMemory(
  chatId: string,
  messageId: string,
  uiScope: WhatsAppDeletedScope,
  deletedAtIso: string,
  senderHint?: 'me' | 'client'
) {
  const list = g.evoMessages[chatId]
  if (list) {
    const idx = list.findIndex((m) => m.id === messageId)
    if (idx >= 0) {
      const prev = list[idx]
      // Preserva classificação mais forte se já estava marcada como everyone
      const finalScope: WhatsAppDeletedScope =
        prev.deleted && prev.deletedScope === 'everyone'
          ? 'everyone'
          : prev.deleted && prev.deletedScope === 'local' && uiScope === 'unknown'
          ? 'local'
          : uiScope
      list[idx] = buildDeletedPlaceholderMessage(prev, finalScope, prev.deletedAt || deletedAtIso)
      if (idx === list.length - 1) {
        const chatIdx = g.evoChats.findIndex((c) => c.id === chatId)
        if (chatIdx >= 0) {
          g.evoChats[chatIdx].lastMessage = getDeletedPreviewLabel(finalScope, list[idx].sender)
        }
      }
    }
  }
}

export async function fetchMessagesFromEvolution(
  chatId: string,
  limit = 120,
  page = 1,
  opts?: { throwOnFailure?: boolean }
) {
  if (!chatId) return []
  // Assina/renova a presença desse chat na Evolution API em background para receber "digitando..." e "online"
  if (page === 1 && !chatId.endsWith('@g.us')) {
    void evoFetch(`/chat/sendPresence/${getCurrentInstanceName()}`, {
      method: 'POST',
      body: JSON.stringify({ number: chatId, delay: 100, presence: 'available' }),
    }).catch(() => {})
  }
  const linkedJids = getAllLinkedJids(chatId)
  const responses = await Promise.all(
    linkedJids.map((jid) =>
      evoFetch(`/chat/findMessages/${getCurrentInstanceName()}`, {
        method: 'POST',
        body: JSON.stringify({
          where: { key: { remoteJid: jid } },
          page,
          limit,
        }),
      }).catch(() => ({ ok: false, data: null }))
    )
  )

  if (opts?.throwOnFailure && !responses.some((r: any) => r?.ok)) {
    throw new Error('Falha ao buscar mensagens da conversa na Evolution API')
  }

  const records: any[] = []
  for (const res of responses) {
    const arr = res.data?.messages?.records || res.data?.records || (Array.isArray(res.data) ? res.data : [])
    if (Array.isArray(arr)) records.push(...arr)
  }

  // Inverter os registros da página (Evolution retorna do mais novo pro mais antigo) para preservar a ordem dentro do mesmo segundo!
  const chronologicalRecords = [...records].reverse()
  const dedupMap = new Map<string, any>()
  const allowedSet = new Set(linkedJids)
  const canonicalChatId = toCanonicalChatId(chatId)
  const inst = getCurrentInstanceName()
  const revokedFromProtocol = new Map<string, { fromMe: boolean; ts: number }>()

  for (const r of chronologicalRecords) {
    const rJid = r?.key?.remoteJid || r?.remoteJid
    if (rJid && !allowedSet.has(rJid)) continue
    if (r?.key?.remoteJidAlt) linkAltJid(rJid, r.key.remoteJidAlt)

    const revokeInfo = detectRevokeProtocolInfo(r)
    if (revokeInfo) {
      revokedFromProtocol.set(revokeInfo.targetId, {
        fromMe: revokeInfo.fromMe,
        ts: revokeInfo.ts,
      })
      void softDeleteMessageInDb(inst, revokeInfo.targetId, 'everyone', null, {
        chatJid: canonicalChatId,
        sender: revokeInfo.fromMe ? 'me' : 'client',
        sentAtUnix: revokeInfo.ts,
      })
      continue
    }

    const parsed = parseEvoMessage(r)
    parsed.chatId = canonicalChatId
    if (!dedupMap.has(parsed.id)) {
      dedupMap.set(parsed.id, parsed)
    }
  }

  const meta = loadMetaStore()
  const clearedTs = meta.clearedAt?.[chatId] || meta.clearedAt?.[canonicalChatId] || 0
  const localDeletedIds = new Set(
    meta.deletedMessageIds?.[chatId] || meta.deletedMessageIds?.[canonicalChatId] || []
  )
  const dbDeletedMap = await getDeletedMessagesMapFromDb(inst, canonicalChatId)

  const transformed: WhatsAppMessage[] = []
  for (const m of Array.from(dedupMap.values())) {
    if (clearedTs && (m._ts || 0) <= clearedTs) continue
    const dbDel = dbDeletedMap.get(m.id)
    const protoDel = revokedFromProtocol.get(m.id)
    if (protoDel) {
      transformed.push(buildDeletedPlaceholderMessage(m, 'everyone'))
    } else if (dbDel) {
      transformed.push(buildDeletedPlaceholderMessage(m, dbDel.deletedScope, dbDel.deletedAt))
    } else if (localDeletedIds.has(m.id)) {
      transformed.push(buildDeletedPlaceholderMessage(m, 'unknown'))
    } else {
      transformed.push(m)
    }
  }

  // Preservar placeholders de mensagens excluídas salvas no Supabase mesmo se a Evolution API não as retornar mais
  const minWindowTs = transformed.length > 0 ? Math.min(...transformed.map((m) => m._ts || 0)) : 0
  for (const [extId, dbDel] of Array.from(dbDeletedMap.entries())) {
    if (dedupMap.has(extId)) continue
    if (clearedTs && dbDel.sentAtUnix && dbDel.sentAtUnix <= clearedTs) continue
    if (page === 1 && minWindowTs > 0 && dbDel.sentAtUnix > 0 && dbDel.sentAtUnix < minWindowTs) {
      continue
    }
    transformed.push(
      buildDeletedPlaceholderMessage(
        {
          id: extId,
          chatId: canonicalChatId,
          sender: dbDel.sender,
          _ts: dbDel.sentAtUnix || Math.floor(new Date(dbDel.deletedAt).getTime() / 1000),
        },
        dbDel.deletedScope,
        dbDel.deletedAt
      )
    )
  }

  const parsedList = transformed.sort((a: any, b: any) => (a._ts || 0) - (b._ts || 0))

  if (page === 1) {
    g.evoMessages[chatId] = parsedList
  } else {
    const existing = g.evoMessages[chatId] || []
    const seen = new Set(existing.map((m) => m.id))
    const merged = [...parsedList.filter((m: any) => !seen.has(m.id)), ...existing]
    g.evoMessages[chatId] = merged.sort((a: any, b: any) => a._ts - b._ts)
  }

  return g.evoMessages[chatId] || []
}

export function getMessages(chatId: string) {
  return g.evoMessages[chatId] || []
}

export async function fetchOlderMessages(chatId: string, count = 50) {
  const current = g.evoMessages[chatId] || []
  const page = Math.max(2, Math.floor(current.length / count) + 1)
  await fetchMessagesFromEvolution(chatId, count, page)
  return true
}

export async function sendMessage(
  to: string,
  text: string,
  attachmentBase64?: string,
  attachmentName?: string,
  mimeType?: string,
  quotedMessageId?: string,
  clientTempId?: string
) {
  const inst = getCurrentInstanceName()
  let numberOrJid = to.trim()
  if (!numberOrJid.includes('@')) {
    const digits = numberOrJid.replace(/\D/g, '')
    numberOrJid = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
  }
  const canonicalTargetJid = toCanonicalChatId(
    numberOrJid.includes('@') ? numberOrJid : `${numberOrJid}@s.whatsapp.net`
  )
  const tempId = clientTempId || `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const resolvedMediaType = attachmentBase64
    ? mimeType?.startsWith('audio/')
      ? 'audio_ptt'
      : mimeType?.startsWith('image/')
      ? 'image'
      : mimeType?.startsWith('video/')
      ? 'video'
      : 'document'
    : null

  await createPendingOutboundMessageInDb(inst, {
    chatJid: canonicalTargetJid,
    clientTempId: tempId,
    text: text || attachmentName || (resolvedMediaType ? '📎 Mídia' : ''),
    mediaType: resolvedMediaType,
    fileName: attachmentName || null,
    mimeType: mimeType || null,
  })

  const quoted = quotedMessageId
    ? { key: { id: quotedMessageId, remoteJid: numberOrJid.includes('@') ? numberOrJid : `${numberOrJid}@s.whatsapp.net` } }
    : undefined

  let res: any
  if (attachmentBase64) {
    const pureBase64 = attachmentBase64.includes(',') ? attachmentBase64.split(',')[1] : attachmentBase64
    if (mimeType?.startsWith('audio/')) {
      res = await evoFetch(`/message/sendWhatsAppAudio/${inst}`, {
        method: 'POST',
        body: JSON.stringify({ number: numberOrJid, audio: pureBase64, encoding: true, quoted }),
      })
    } else {
      const mediatype = mimeType?.startsWith('image/')
        ? 'image'
        : mimeType?.startsWith('video/')
        ? 'video'
        : 'document'
      res = await evoFetch(`/message/sendMedia/${inst}`, {
        method: 'POST',
        body: JSON.stringify({
          number: numberOrJid,
          mediatype,
          mimetype: mimeType || 'application/octet-stream',
          caption: text || '',
          media: pureBase64,
          fileName: attachmentName || 'arquivo',
          quoted,
        }),
      })
    }
  } else {
    res = await evoFetch(`/message/sendText/${inst}`, {
      method: 'POST',
      body: JSON.stringify({ number: numberOrJid, text, quoted }),
    })
  }

  if (!res.ok) {
    const errMsg = res.data?.message || res.data?.error || 'Falha ao enviar via Evolution API'
    await finalizePendingOutboundMessageInDb(inst, {
      clientTempId: tempId,
      status: 'failed',
      errorText: errMsg,
    })
    throw new Error(errMsg)
  }

  const parsed = res.data?.key
    ? parseEvoMessage(res.data)
    : {
        id: `sent-${Date.now()}`,
        chatId: to,
        sender: 'me',
        text: text || attachmentName || '📎 Mídia',
        mediaType: resolvedMediaType,
        fileName: attachmentName || null,
        timestamp: formatTime(Math.floor(Date.now() / 1000)),
        _ts: Math.floor(Date.now() / 1000),
        status: 'sent',
      }

  await finalizePendingOutboundMessageInDb(inst, {
    clientTempId: tempId,
    externalId: parsed.id,
    status: 'sent',
  })

  if (attachmentBase64) {
    void getConnectionContextByInstance(inst).then((ctx) => {
      if (!ctx) return
      void mirrorWhatsAppMediaToStorage({
        organizationId: ctx.organizationId,
        connectionId: ctx.connectionId,
        instanceName: inst,
        externalMessageId: parsed.id,
        mediaType: resolvedMediaType,
        mimeType: mimeType || 'application/octet-stream',
        fileName: attachmentName || null,
        base64Override: attachmentBase64,
      })
    })
  }

  const rawTarget = parsed.chatId || to
  const targetJid = toCanonicalChatId(rawTarget)
  const meta = loadMetaStore()
  const linked = new Set(getAllLinkedJids(targetJid))
  if (meta.deleted?.some((id) => linked.has(id))) {
    meta.deleted = meta.deleted.filter((id) => !linked.has(id))
    saveMetaStore(meta)
  }

  if (!g.evoMessages[targetJid]) g.evoMessages[targetJid] = []
  if (!g.evoMessages[targetJid].find((m) => m.id === parsed.id)) {
    g.evoMessages[targetJid].push(parsed)
  }

  const cIdx = g.evoChats.findIndex((c) => c.id === targetJid)
  if (cIdx >= 0) {
    g.evoChats[cIdx] = {
      ...g.evoChats[cIdx],
      lastMessage: parsed.text,
      lastMessageFromMe: true,
      lastMessageStatus: parsed.status,
      timestamp: parsed.timestamp,
      _ts: parsed._ts,
    }
  } else {
    g.evoChats.unshift({
      id: targetJid,
      name: g.evoContacts[targetJid]?.name || targetJid.split('@')[0],
      number: targetJid.split('@')[0],
      avatar: g.evoContacts[targetJid]?.avatar || null,
      lastMessage: parsed.text,
      lastMessageFromMe: true,
      lastMessageStatus: parsed.status,
      timestamp: parsed.timestamp,
      unreadCount: 0,
      online: false,
      isGroup: targetJid.endsWith('@g.us'),
      archived: false,
      pinned: false,
      _ts: parsed._ts,
    })
  }
  g.evoEmitter.emit('message', { chatId: targetJid, message: parsed })
  g.evoEmitter.emit('chats_update')

  return { message: parsed, chatId: targetJid }
}

export async function downloadMedia(msgId: string, chatId?: string): Promise<string | null> {
  if (g.evoMediaCache[msgId]) return g.evoMediaCache[msgId]
  const res = await evoFetch(`/chat/getBase64FromMediaMessage/${getCurrentInstanceName()}`, {
    method: 'POST',
    body: JSON.stringify({
      message: { key: { id: msgId, ...(chatId ? { remoteJid: chatId } : {}) } },
      convertToMp4: false,
    }),
  })
  if (res.ok && res.data?.base64) {
    const mime = res.data.mimetype || 'application/octet-stream'
    const dataUrl = res.data.base64.startsWith('data:')
      ? res.data.base64
      : `data:${mime};base64,${res.data.base64}`
    g.evoMediaCache[msgId] = dataUrl
    return dataUrl
  }
  return null
}

export async function resolveExistingChatId(query: string, contactName?: string) {
  const trimmed = query.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 8) {
    return { chatId: trimmed, name: contactName || trimmed, number: trimmed, avatar: null, found: false }
  }
  const normalized = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits

  const variants = buildBrPhoneVariants(normalized)
  const res = await evoFetch(`/chat/whatsappNumbers/${getCurrentInstanceName()}`, {
    method: 'POST',
    body: JSON.stringify({ numbers: variants.length > 0 ? variants : [normalized] }),
  })

  const rows = Array.isArray(res.data) ? res.data : []
  const match = rows.find((r: any) => r?.exists) || rows[0] || null
  const jid = match?.jid || `${normalized}@s.whatsapp.net`
  const linkedLid = g.evoPhoneToLid[jid]
  const cleanName = (contactName || '').trim().toLowerCase()

  const existingChat = g.evoChats.find(
    (c) =>
      c.id === jid ||
      (linkedLid && c.id === linkedLid) ||
      c.number.slice(-8) === normalized.slice(-8) ||
      (cleanName.length >= 3 && c.name?.trim().toLowerCase() === cleanName)
  )

  if (existingChat && jid.endsWith('@s.whatsapp.net') && existingChat.id.endsWith('@lid')) {
    linkAltJid(existingChat.id, jid)
  }

  return {
    chatId: existingChat?.id || jid,
    name: existingChat?.name || g.evoContacts[jid]?.name || contactName || `+${normalized}`,
    number: (existingChat?.id || jid).split('@')[0],
    avatar: existingChat?.avatar || g.evoContacts[jid]?.avatar || null,
    found: Boolean(existingChat || match?.exists),
  }
}

export async function forceSync(activeChatId?: string | null) {
  const inst = getCurrentInstanceName()
  const chats = await fetchChatsFromEvolution(true, {
    throwOnFailure: true,
    awaitPersistence: true,
  })

  let activeMessagesCount = 0
  if (activeChatId) {
    const activeMsgs = await fetchMessagesFromEvolution(activeChatId, 60, 1, {
      throwOnFailure: true,
    })
    activeMessagesCount = activeMsgs.length
    for (const m of activeMsgs.slice(-20)) {
      if (m?.sender === 'me' && m?.status) {
        await updateMessageStatusMonotonic(inst, m.id, m.status).catch(() => {})
      }
      await persistIncomingOrSentMessage(inst, m).catch(() => {})
    }
  }

  g.evoEmitter.emit('chats_update')
  return {
    success: true,
    chatsCount: chats.length,
    contactsCount: Object.keys(g.evoContacts).length,
    labelsCount: getLabels().length,
    activeMessagesCount,
    syncedAt: new Date().toISOString(),
    scope: 'evolution_conversations_and_metadata',
  }
}

export async function performChatAction(chatId: string, action: string, payload?: any) {
  const meta = loadMetaStore()
  const idx = g.evoChats.findIndex((c) => c.id === chatId)

  switch (action) {
    case 'markRead': {
      const lastMsgTs = idx >= 0 ? g.evoChats[idx]._ts || 0 : 0
      const nowSec = Math.max(Math.floor(Date.now() / 1000), lastMsgTs)
      const fallbackRaw = idx >= 0 ? (g.evoChats[idx]._rawEvoUnread ?? g.evoChats[idx].unreadCount ?? 0) : 0
      for (const jid of getAllLinkedJids(chatId)) {
        const rawForJid = g.evoLastRawEvoUnread[jid] ?? fallbackRaw
        g.evoReadAt[jid] = nowSec
        meta.readAt[jid] = nowSec
        g.evoUnreadBase[jid] = rawForJid
        meta.unreadBase[jid] = rawForJid
      }
      saveMetaStore(meta)
      if (idx >= 0) g.evoChats[idx].unreadCount = 0
      await markChatReadInDb(getCurrentInstanceName(), chatId, nowSec)
      const msgs = (g.evoMessages[chatId] || []).filter((m) => m.sender === 'client').slice(-10)
      const linkedJids = getAllLinkedJids(chatId)
      const readMessages: any[] = []
      for (const m of msgs) {
        for (const jid of linkedJids) {
          readMessages.push({ remoteJid: jid, fromMe: false, id: m.id })
        }
      }
      if (readMessages.length > 0) {
        await evoFetch(`/chat/markMessageAsRead/${getCurrentInstanceName()}`, {
          method: 'POST',
          body: JSON.stringify({ readMessages }),
        }).catch(() => {})
      }
      break
    }
    case 'markUnread': {
      for (const jid of getAllLinkedJids(chatId)) {
        delete g.evoReadAt[jid]
        delete meta.readAt[jid]
        delete g.evoUnreadBase[jid]
        delete meta.unreadBase[jid]
      }
      saveMetaStore(meta)
      if (idx >= 0) g.evoChats[idx].unreadCount = Math.max(1, g.evoChats[idx].unreadCount || 1)
      const lastMsg = (g.evoMessages[chatId] || []).slice(-1)[0]
      await evoFetch(`/chat/markChatUnread/${getCurrentInstanceName()}`, {
        method: 'POST',
        body: JSON.stringify({
          chat: chatId,
          ...(lastMsg
            ? {
                lastMessage: {
                  key: {
                    remoteJid: chatId,
                    fromMe: lastMsg.sender === 'me',
                    id: lastMsg.id,
                  },
                },
              }
            : {}),
        }),
      }).catch(() => {})
      break
    }
    case 'mute': {
      const dur = Number(payload?.durationMs) || 8 * 60 * 60 * 1000
      const until = Date.now() + dur
      meta.mutedUntil[chatId] = until
      saveMetaStore(meta)
      if (idx >= 0) {
        g.evoChats[idx].muted = true
        g.evoChats[idx].muteEndTime = until
      }
      break
    }
    case 'unmute': {
      delete meta.mutedUntil[chatId]
      saveMetaStore(meta)
      if (idx >= 0) {
        g.evoChats[idx].muted = false
        g.evoChats[idx].muteEndTime = 0
      }
      break
    }
    case 'archive':
    case 'unarchive': {
      const archive = action === 'archive'
      if (idx >= 0) g.evoChats[idx].archived = archive
      if (archive) {
        if (!meta.archived.includes(chatId)) meta.archived.push(chatId)
      } else {
        meta.archived = meta.archived.filter((id) => id !== chatId)
      }
      saveMetaStore(meta)
      await updateChatArchiveInDb(getCurrentInstanceName(), chatId, archive)
      const lastMsg = (g.evoMessages[chatId] || []).slice(-1)[0]
      const archRes = await evoFetch(`/chat/archiveChat/${getCurrentInstanceName()}`, {
        method: 'POST',
        body: JSON.stringify({
          chat: chatId,
          archive,
          ...(lastMsg
            ? {
                lastMessage: {
                  key: {
                    remoteJid: chatId,
                    fromMe: lastMsg.sender === 'me',
                    id: lastMsg.id,
                  },
                },
              }
            : {}),
        }),
      }).catch((err: any) => ({ ok: false, status: 500, data: { message: err?.message } }))
      void recordWhatsAppAudit({
        instanceName: getCurrentInstanceName(),
        action: archive ? 'archive' : 'unarchive',
        targetType: 'chat',
        targetId: chatId,
        origin: 'sumios_ui',
        result: archRes.ok ? 'success' : 'error',
        errorText: archRes.ok ? undefined : String(archRes.data?.message || `HTTP ${archRes.status}`),
      })
      break
    }
    case 'block':
    case 'unblock': {
      const status = action === 'block' ? 'block' : 'unblock'
      if (action === 'block' && !meta.blocked.includes(chatId)) meta.blocked.push(chatId)
      if (action === 'unblock') meta.blocked = meta.blocked.filter((id) => id !== chatId)
      saveMetaStore(meta)
      await evoFetch(`/message/updateBlockStatus/${getCurrentInstanceName()}`, {
        method: 'POST',
        body: JSON.stringify({ number: chatId, status }),
      }).catch(() => {})
      break
    }
    case 'toggleFavorite':
      if (meta.favorites.includes(chatId)) {
        meta.favorites = meta.favorites.filter((id) => id !== chatId)
      } else {
        meta.favorites.push(chatId)
      }
      saveMetaStore(meta)
      break
    case 'createList':
      if (payload?.listName && !meta.lists[payload.listName]) {
        meta.lists[payload.listName] = []
        saveMetaStore(meta)
      }
      break
    case 'assignList':
      if (payload?.listName) {
        if (!meta.lists[payload.listName]) meta.lists[payload.listName] = []
        const arr = meta.lists[payload.listName]
        if (arr.includes(chatId)) {
          meta.lists[payload.listName] = arr.filter((id) => id !== chatId)
        } else {
          arr.push(chatId)
        }
        saveMetaStore(meta)
      }
      break
    case 'createLabel': {
      const name = String(payload?.name || '').trim()
      const color = resolveLabelColor(payload?.color, (meta.labels || []).length)
      if (name) {
        if (!meta.labels) meta.labels = []
        const existing = meta.labels.find((l) => l.name.toLowerCase() === name.toLowerCase())
        if (!existing) {
          const newLabel: WhatsAppLabel = {
            id: `lbl-${Date.now()}`,
            name,
            color,
          }
          // Tenta criar na Evolution API caso suportado pela versão conectada
          const createdRes = await evoFetch(`/label/createLabel/${getCurrentInstanceName()}`, {
            method: 'POST',
            body: JSON.stringify({ name, color }),
          }).catch(() => ({ ok: false, data: null }))
          if (createdRes.ok && createdRes.data?.id) {
            newLabel.id = String(createdRes.data.id)
          }
          meta.labels.push(newLabel)
          saveMetaStore(meta)
        }
      }
      break
    }
    case 'deleteLabel': {
      const labelId = String(payload?.labelId || '')
      if (labelId && meta.labels) {
        await evoFetch(`/label/deleteLabel/${getCurrentInstanceName()}`, {
          method: 'DELETE',
          body: JSON.stringify({ labelId }),
        }).catch(() => ({ ok: false }))
        meta.labels = meta.labels.filter((l) => l.id !== labelId)
        if (meta.chatLabels) {
          for (const jid of Object.keys(meta.chatLabels)) {
            meta.chatLabels[jid] = meta.chatLabels[jid].filter((id) => id !== labelId)
          }
        }
        saveMetaStore(meta)
        void recordWhatsAppAudit({
          instanceName: getCurrentInstanceName(),
          action: 'deleteLabel',
          targetType: 'label',
          targetId: labelId,
          origin: 'sumios_ui',
          result: 'success',
        })
      }
      break
    }
    case 'assignLabel': {
      const labelId = String(payload?.labelId || '')
      if (labelId) {
        if (!meta.chatLabels) meta.chatLabels = {}
        if (!meta.removedChatLabels) meta.removedChatLabels = {}
        const linked = getAllLinkedJids(chatId)
        const currentAll = new Set<string>(
          linked.flatMap((j) => meta.chatLabels?.[j] || [])
        )
        const idxChat = g.evoChats.findIndex((c) => c.id === chatId)
        const visibleLabels: string[] =
          idxChat >= 0 && Array.isArray(g.evoChats[idxChat].labels)
            ? g.evoChats[idxChat].labels.map(String)
            : []
        const isRemoving = currentAll.has(labelId) || visibleLabels.includes(labelId)

        for (const jid of linked) {
          const cur = meta.chatLabels[jid] || []
          const curRemoved = meta.removedChatLabels[jid] || []
          if (isRemoving) {
            meta.chatLabels[jid] = cur.filter((id) => id !== labelId)
            if (!curRemoved.includes(labelId)) {
              meta.removedChatLabels[jid] = [...curRemoved, labelId]
            }
          } else {
            meta.chatLabels[jid] = cur.includes(labelId) ? cur : [...cur, labelId]
            meta.removedChatLabels[jid] = curRemoved.filter((id) => id !== labelId)
          }
        }
        saveMetaStore(meta)
        await syncMetaToSupabase(getCurrentInstanceName(), meta)
        await evoFetch(`/label/handleLabel/${getCurrentInstanceName()}`, {
          method: 'POST',
          body: JSON.stringify({
            number: chatId,
            labelId,
            action: isRemoving ? 'remove' : 'add',
          }),
        }).catch(() => {})
      }
      break
    }
    case 'clear': {
      const nowSec = Math.floor(Date.now() / 1000)
      meta.clearedAt[chatId] = nowSec
      saveMetaStore(meta)
      g.evoMessages[chatId] = []
      if (idx >= 0) g.evoChats[idx].lastMessage = ''
      await evoFetch(`/chat/clearChat/${getCurrentInstanceName()}`, {
        method: 'POST',
        body: JSON.stringify({ chat: chatId, remoteJid: chatId }),
      }).catch(() => {})
      break
    }
    case 'delete': {
      const lastMsg = (g.evoMessages[chatId] || []).slice(-1)[0]
      for (const jid of getAllLinkedJids(chatId)) {
        if (!meta.deleted.includes(jid)) meta.deleted.push(jid)
        meta.clearedAt[jid] = Math.floor(Date.now() / 1000)
      }
      saveMetaStore(meta)
      await syncMetaToSupabase(getCurrentInstanceName(), meta)
      g.evoChats = g.evoChats.filter((c) => c.id !== chatId)
      delete g.evoMessages[chatId]
      const delRes = await evoFetch(`/chat/deleteChat/${getCurrentInstanceName()}`, {
        method: 'DELETE',
        body: JSON.stringify({
          chat: chatId,
          remoteJid: chatId,
          ...(lastMsg
            ? {
                lastMessage: {
                  key: {
                    remoteJid: chatId,
                    fromMe: lastMsg.sender === 'me',
                    id: lastMsg.id,
                  },
                },
              }
            : {}),
        }),
      }).catch(() => ({ ok: false }))
      if (!delRes.ok) {
        await evoFetch(`/chat/archiveChat/${getCurrentInstanceName()}`, {
          method: 'POST',
          body: JSON.stringify({ chat: chatId, archive: true }),
        }).catch(() => {})
      }
      break
    }
    case 'renameContact': {
      const inst = getCurrentInstanceName()
      const newName = String(payload?.name || '').trim()
      const canonical = toCanonicalChatId(chatId)
      await updateContactCrmNameInDb(inst, canonical, newName)
      for (const jid of getAllLinkedJids(canonical)) {
        g.evoContacts[jid] = {
          ...g.evoContacts[jid],
          crmName: newName || undefined,
          name: newName || g.evoContacts[jid]?.pushName || canonical.split('@')[0],
        }
      }
      if (idx >= 0) {
        g.evoChats[idx].name = resolveBestContactName(canonical)
      }
      void recordWhatsAppAudit({
        instanceName: inst,
        action: 'renameContact',
        targetType: 'contact',
        targetId: canonical,
        origin: 'sumios_ui',
        result: 'success',
        metadata: { newName },
      })
      break
    }
    case 'refreshAvatar': {
      const inst = getCurrentInstanceName()
      const canonical = toCanonicalChatId(chatId)
      for (const jid of getAllLinkedJids(canonical)) {
        delete g.evoPicMissingUntil[jid]
      }
      const pic = await fetchProfilePictureForLinkedJids(inst, canonical)
      if (pic) {
        g.evoContacts[canonical] = { ...g.evoContacts[canonical], avatar: pic }
        if (idx >= 0) g.evoChats[idx].avatar = pic
        const ctx = await getConnectionContextByInstance(inst)
        if (ctx) {
          await resolveOrUpsertContactAndChat(ctx, {
            rawJid: canonical,
            altJid: g.evoPhoneToLid[canonical] || null,
            avatarUrl: pic,
          })
        }
      }
      break
    }
  }

  g.evoEmitter.emit('chats_update')
}

export async function fetchBusinessProfileForChat(chatId: string) {
  const inst = getCurrentInstanceName()
  const canonical = toCanonicalChatId(chatId)
  const linked = getAllLinkedJids(canonical)
  const target = linked.find((j) => j.endsWith('@s.whatsapp.net')) || canonical
  if (!target || target.endsWith('@g.us')) {
    return { isBusiness: false, isVerified: false }
  }
  const res = await evoFetch(
    `/chat/fetchBusinessProfile/${inst}`,
    { method: 'POST', body: JSON.stringify({ number: target }) },
    6000
  ).catch(() => ({ ok: false, data: null }))

  const d = res?.data
  if (!res.ok || !d || !d.isBusiness) {
    return { isBusiness: false, isVerified: false }
  }

  const verifiedName = typeof d.verifiedName === 'string' && d.verifiedName.trim() ? d.verifiedName.trim() : null
  return {
    isBusiness: true,
    isVerified: Boolean(verifiedName || d.verified === true),
    verifiedName,
    category: d.category || null,
    description: d.description || null,
    address: d.address || null,
    website: Array.isArray(d.website) ? d.website : d.website ? [String(d.website)] : [],
    businessHours: d.business_hours || null,
  }
}

export async function performMessageAction(
  chatId: string,
  messageId: string,
  action: 'react' | 'deleteForEveryone' | 'deleteForMe',
  payload?: { emoji?: string; fromMe?: boolean }
) {
  if (action === 'react' && payload?.emoji !== undefined) {
    await evoFetch(`/message/sendReaction/${getCurrentInstanceName()}`, {
      method: 'POST',
      body: JSON.stringify({
        key: {
          remoteJid: chatId,
          fromMe: Boolean(payload.fromMe),
          id: messageId,
        },
        reaction: payload.emoji,
      }),
    })
    return { success: true }
  }

  if (action === 'deleteForEveryone') {
    const inst = getCurrentInstanceName()
    const fromMe = payload?.fromMe !== undefined ? Boolean(payload.fromMe) : true
    const delRes = await evoFetch(`/chat/deleteMessageForEveryone/${inst}`, {
      method: 'DELETE',
      body: JSON.stringify({
        id: messageId,
        remoteJid: chatId,
        fromMe,
      }),
    }).catch((err: any) => ({ ok: false, status: 500, data: { message: err?.message } }))

    const canonicalChat = toCanonicalChatId(chatId)
    if (!delRes.ok) {
      const errText = String(delRes.data?.message || `HTTP ${delRes.status}`)
      void recordWhatsAppAudit({
        instanceName: inst,
        action: 'deleteForEveryone',
        targetType: 'message',
        targetId: messageId,
        origin: 'sumios_ui',
        result: 'error',
        errorText: errText,
        metadata: { chatId: canonicalChat, fromMe },
      })
      return {
        success: false,
        providerSynced: false,
        error: `Não foi possível apagar para todos no WhatsApp (${errText}).`,
      }
    }

    const nowIso = new Date().toISOString()
    const meta = loadMetaStore()
    if (!meta.deletedMessageIds) meta.deletedMessageIds = {}
    for (const jid of getAllLinkedJids(canonicalChat)) {
      if (!meta.deletedMessageIds[jid]) meta.deletedMessageIds[jid] = []
      if (!meta.deletedMessageIds[jid].includes(messageId)) {
        meta.deletedMessageIds[jid].push(messageId)
      }
    }
    saveMetaStore(meta)
    await softDeleteMessageInDb(inst, messageId, 'everyone', null, {
      chatJid: canonicalChat,
      sender: fromMe ? 'me' : 'client',
    })

    applyDeletedStateToMemory(canonicalChat, messageId, 'everyone', nowIso, fromMe ? 'me' : 'client')
    g.evoEmitter.emit('message_deleted', {
      chatId: canonicalChat,
      messageId,
      deletedScope: 'everyone',
      deletedAt: nowIso,
    })
    g.evoEmitter.emit('chats_update')
    void recordWhatsAppAudit({
      instanceName: inst,
      action: 'deleteForEveryone',
      targetType: 'message',
      targetId: messageId,
      origin: 'sumios_ui',
      result: 'success',
      metadata: { chatId: canonicalChat, fromMe },
    })
    return {
      success: true,
      providerSynced: true,
      deletedScope: 'everyone' as const,
    }
  }

  if (action === 'deleteForMe') {
    const inst = getCurrentInstanceName()
    const fromMe = payload?.fromMe !== undefined ? Boolean(payload.fromMe) : false
    const nowIso = new Date().toISOString()
    const meta = loadMetaStore()
    if (!meta.deletedMessageIds) meta.deletedMessageIds = {}
    const canonicalChat = toCanonicalChatId(chatId)
    for (const jid of getAllLinkedJids(canonicalChat)) {
      if (!meta.deletedMessageIds[jid]) meta.deletedMessageIds[jid] = []
      if (!meta.deletedMessageIds[jid].includes(messageId)) {
        meta.deletedMessageIds[jid].push(messageId)
      }
    }
    saveMetaStore(meta)
    await softDeleteMessageInDb(inst, messageId, 'local', null, {
      chatJid: canonicalChat,
      sender: fromMe ? 'me' : 'client',
    })

    applyDeletedStateToMemory(canonicalChat, messageId, 'local', nowIso, fromMe ? 'me' : 'client')
    g.evoEmitter.emit('message_deleted', {
      chatId: canonicalChat,
      messageId,
      deletedScope: 'local',
      deletedAt: nowIso,
    })
    g.evoEmitter.emit('chats_update')
    void recordWhatsAppAudit({
      instanceName: inst,
      action: 'deleteForMe',
      targetType: 'message',
      targetId: messageId,
      origin: 'sumios_ui',
      result: 'success',
      metadata: { chatId: canonicalChat, fromMe },
    })
    return {
      success: true,
      providerSynced: false,
      deletedScope: 'local' as const,
    }
  }

  return { success: false }
}

// ─── Webhook Handler (Tempo Real da Evolution API -> SSE) ─────────────────────
export async function handleEvolutionWebhook(body: any) {
  const instanceName = String(body?.instance || '').trim() || DEFAULT_INSTANCE_NAME
  await hydrateInstanceMetaFromSupabase(instanceName)
  return runWithWhatsAppInstance(instanceName, () => handleEvolutionWebhookInternal(body, instanceName))
}

async function handleEvolutionWebhookInternal(body: any, instanceName: string) {
  const event = String(body?.event || '').toUpperCase().replace(/\./g, '_')
  const data = body?.data

  // Idempotência para eventos com identificador único (mensagens / exclusões)
  const rawKeyId =
    (Array.isArray(data) ? data[0]?.key?.id || data[0]?.id : data?.key?.id || data?.id) || ''
  if (rawKeyId && (event === 'MESSAGES_UPSERT' || event === 'MESSAGES_DELETE')) {
    const idem = await recordWebhookIdempotency(
      instanceName,
      event,
      `${event}:${rawKeyId}`,
      body
    )
    if (idem.isDuplicate) return
  }

  if (event === 'QRCODE_UPDATED') {
    const b64 = data?.qrcode?.base64
    if (b64) {
      g.evoQR = b64.startsWith('data:') ? b64 : `data:image/png;base64,${b64}`
      g.evoStatus = 'connecting'
      g.evoEmitter.emit('status', getStatus())
    }
    return
  }

  if (event === 'CONNECTION_UPDATE') {
    const st = data?.state
    if (st === 'open') {
      g.evoStatus = 'connected'
      g.evoQR = null
      void syncConnectionStatusToDb(instanceName, 'connected').catch(() => {})
      void refreshInstanceProfile()
        .then(() => g.evoEmitter.emit('status', getStatus()))
        .catch(() => {})
      // Gap recovery: buscar conversas e mensagens recentes desde o último timestamp salvo
      void getConnectionLastTimestampFromDb(instanceName)
        .then(() =>
          fetchChatsFromEvolution(true, { awaitPersistence: true }).then(() =>
            g.evoEmitter.emit('chats_update')
          )
        )
        .catch(() => {})
    } else if (st === 'close') {
      g.evoStatus = 'disconnected'
      await syncConnectionStatusToDb(instanceName, 'disconnected').catch(() => {})
      g.evoEmitter.emit('status', getStatus())
    } else if (st === 'connecting') {
      g.evoStatus = 'connecting'
      await syncConnectionStatusToDb(instanceName, 'connecting').catch(() => {})
      g.evoEmitter.emit('status', getStatus())
    }
    return
  }

  if (event === 'LABELS_EDIT' && data) {
    const items = Array.isArray(data) ? data : [data]
    const meta = loadMetaStore()
    if (!meta.labels) meta.labels = []
    for (const l of items) {
      if (!l?.id || !l?.name) continue
      const idx = meta.labels.findIndex((x) => x.id === String(l.id))
      const updated: WhatsAppLabel = {
        id: String(l.id),
        name: String(l.name),
        color: resolveLabelColor(l.color ?? l.predefinedId, idx >= 0 ? idx : meta.labels.length),
      }
      if (l.deleted) {
        meta.labels = meta.labels.filter((x) => x.id !== String(l.id))
      } else if (idx >= 0) {
        meta.labels[idx] = updated
      } else {
        meta.labels.push(updated)
      }
    }
    saveMetaStore(meta)
    g.evoEmitter.emit('chats_update')
    return
  }

  if (event === 'LABELS_ASSOCIATION' && data) {
    const items = Array.isArray(data) ? data : [data]
    const meta = loadMetaStore()
    if (!meta.chatLabels) meta.chatLabels = {}
    for (const assoc of items) {
      const cId = assoc?.chatId || assoc?.jid
      const lId = assoc?.labelId ? String(assoc.labelId) : ''
      if (!cId || !lId) continue
      const cur = meta.chatLabels[cId] || []
      if (assoc.type === 'remove') {
        meta.chatLabels[cId] = cur.filter((id) => id !== lId)
      } else if (!cur.includes(lId)) {
        meta.chatLabels[cId] = [...cur, lId]
      }
    }
    saveMetaStore(meta)
    g.evoEmitter.emit('chats_update')
    return
  }

  if (event === 'CONTACTS_UPSERT' && data) {
    const items = Array.isArray(data) ? data : [data]
    const ctx = await getConnectionContextByInstance(instanceName)
    let changed = false
    for (const ct of items) {
      const rawJid = ct?.remoteJid || ct?.id
      if (!rawJid || typeof rawJid !== 'string' || !rawJid.includes('@')) continue
      const chatId = toCanonicalChatId(rawJid, ct?.remoteJidAlt)
      const verified = typeof ct?.verifiedName === 'string' ? ct.verifiedName.trim() : ''
      const push = String(ct?.pushName || ct?.notify || ct?.businessName || '').trim()
      const pic = typeof ct?.profilePicUrl === 'string' && ct.profilePicUrl ? ct.profilePicUrl : undefined

      const cur = g.evoContacts[chatId]
      g.evoContacts[chatId] = {
        ...cur,
        verifiedName: verified || cur?.verifiedName,
        pushName: (push && !/^\d+$/.test(push)) ? push : cur?.pushName,
        avatar: pic || cur?.avatar,
        name: cur?.crmName || verified || ((push && !/^\d+$/.test(push)) ? push : cur?.name) || '',
      }
      if (pic) delete g.evoPicMissingUntil[chatId]

      const cIdx = g.evoChats.findIndex((c) => c.id === chatId)
      if (cIdx >= 0) {
        g.evoChats[cIdx].name = resolveBestContactName(chatId, rawJid, verified, push)
        if (pic) g.evoChats[cIdx].avatar = pic
      }
      if (ctx) {
        await resolveOrUpsertContactAndChat(ctx, {
          rawJid,
          altJid: ct?.remoteJidAlt || null,
          pushName: (push && !/^\d+$/.test(push)) ? push : null,
          avatarUrl: pic || null,
          isGroup: chatId.endsWith('@g.us'),
        })
      }
      changed = true
    }
    if (changed) g.evoEmitter.emit('chats_update')
    return
  }

  if (event === 'CHATS_UPDATE' || event === 'CHATS_UPSERT') {
    const items = Array.isArray(data) ? data : [data]
    const meta = loadMetaStore()
    let changed = false
    for (const item of items) {
      const rawId = item?.remoteJid || item?.id
      if (!rawId) continue
      const chatId = toCanonicalChatId(rawId)
      if (item?.archived !== undefined || item?.archive !== undefined) {
        const isArch = Boolean(item.archived ?? item.archive)
        if (isArch && !meta.archived.includes(chatId)) {
          meta.archived.push(chatId)
          changed = true
        } else if (!isArch && meta.archived.includes(chatId)) {
          meta.archived = meta.archived.filter((id) => id !== chatId)
          changed = true
        }
        const cIdx = g.evoChats.findIndex((c) => c.id === chatId)
        if (cIdx >= 0) g.evoChats[cIdx].archived = isArch
        void updateChatArchiveInDb(instanceName, chatId, isArch)
      }
    }
    if (changed) saveMetaStore(meta)
    g.evoEmitter.emit('chats_update')
    return
  }

  if (event === 'MESSAGES_DELETE' && data) {
    const items = Array.isArray(data) ? data : [data]
    const meta = loadMetaStore()
    if (!meta.deletedMessageIds) meta.deletedMessageIds = {}
    const nowIso = new Date().toISOString()
    for (const item of items) {
      const msgId = item?.key?.id || item?.id
      const rawJid = item?.key?.remoteJid || item?.remoteJid
      if (!msgId || !rawJid) continue
      const chatId = toCanonicalChatId(rawJid, item?.key?.remoteJidAlt)
      if (!meta.deletedMessageIds[chatId]) meta.deletedMessageIds[chatId] = []
      if (!meta.deletedMessageIds[chatId].includes(msgId)) {
        meta.deletedMessageIds[chatId].push(msgId)
      }

      const dbScope = classifyEvolutionDeleteScope(item)
      const uiScope = mapDbDeletedScopeToUi(dbScope)
      const senderHint: 'me' | 'client' = item?.key?.fromMe ? 'me' : 'client'

      applyDeletedStateToMemory(chatId, msgId, uiScope, nowIso, senderHint)
      void softDeleteMessageInDb(instanceName, msgId, dbScope, item?.participant || null, {
        chatJid: chatId,
        sender: senderHint,
      })
      g.evoEmitter.emit('message_deleted', {
        chatId,
        messageId: msgId,
        deletedScope: uiScope,
        deletedAt: nowIso,
      })
    }
    saveMetaStore(meta)
    g.evoEmitter.emit('chats_update')
    return
  }

  if (event === 'MESSAGES_UPSERT' && data) {
    const items = Array.isArray(data) ? data : [data]
    for (const item of items) {
      if (!item?.key?.remoteJid) continue
      const rawJid = item.key.remoteJid
      if (isIgnoredNoiseJid(rawJid)) continue
      const chatId = toCanonicalChatId(rawJid, item.key.remoteJidAlt)

      // Tratamento de reação (emoji): atualizar reação na mensagem alvo sem inserir nova linha
      const reactionMsg = item?.message?.reactionMessage
      if (reactionMsg?.key?.id) {
        const targetExtId = String(reactionMsg.key.id)
        const emoji = String(reactionMsg.text || '')
        const senderKey = item.key.fromMe ? 'me' : chatId
        void applyReactionToMessageInDb(instanceName, {
          targetExternalId: targetExtId,
          senderKey,
          emoji,
        })
        g.evoEmitter.emit('message_reaction', {
          chatId,
          messageId: targetExtId,
          senderKey,
          emoji,
        })
        continue
      }

      // Detectar protocolMessage REVOKE (Apagar para todos) recebido em tempo real via MESSAGES_UPSERT
      const revokeInfo = detectRevokeProtocolInfo(item)
      if (revokeInfo) {
        const nowIso = new Date().toISOString()
        const meta = loadMetaStore()
        if (!meta.deletedMessageIds) meta.deletedMessageIds = {}
        if (!meta.deletedMessageIds[chatId]) meta.deletedMessageIds[chatId] = []
        if (!meta.deletedMessageIds[chatId].includes(revokeInfo.targetId)) {
          meta.deletedMessageIds[chatId].push(revokeInfo.targetId)
          saveMetaStore(meta)
        }
        const senderHint: 'me' | 'client' = revokeInfo.fromMe ? 'me' : 'client'
        applyDeletedStateToMemory(chatId, revokeInfo.targetId, 'everyone', nowIso, senderHint)
        void softDeleteMessageInDb(instanceName, revokeInfo.targetId, 'everyone', item?.participant || null, {
          chatJid: chatId,
          sender: senderHint,
          sentAtUnix: revokeInfo.ts,
        })
        g.evoEmitter.emit('message_deleted', {
          chatId,
          messageId: revokeInfo.targetId,
          deletedScope: 'everyone',
          deletedAt: nowIso,
        })
        g.evoEmitter.emit('chats_update')
        continue
      }

      const meta = loadMetaStore()
      const parsed = parseEvoMessage(item)
      parsed.chatId = chatId

      // Nunca ressuscitar mensagem já excluída no SUMIOS ou no banco
      const deletedIdsForChat = meta.deletedMessageIds?.[chatId] || []
      if (deletedIdsForChat.includes(parsed.id)) continue
      const dbPersist = await persistIncomingOrSentMessage(instanceName, parsed, item)
      if (dbPersist.ignoredBecauseDeleted) continue
      if (parsed._ts > 0) {
        void updateConnectionLastTimestampInDb(instanceName, parsed._ts)
      }
      if (parsed.mediaType) {
        void getConnectionContextByInstance(instanceName).then((ctx) => {
          if (!ctx) return
          void mirrorWhatsAppMediaToStorage({
            organizationId: ctx.organizationId,
            connectionId: ctx.connectionId,
            instanceName,
            externalMessageId: parsed.id,
            mediaType: parsed.mediaType,
            rawMessagePayload: item,
          })
        })
      }

      // Só reativar chat excluído se for mensagem NOVA (não evento antigo de sync)
      const isRecentMessage = parsed._ts > Math.floor(Date.now() / 1000) - 300
      const linked = new Set(getAllLinkedJids(chatId))
      if (isRecentMessage && meta.deleted?.some((id) => linked.has(id))) {
        meta.deleted = meta.deleted.filter((id) => !linked.has(id))
        saveMetaStore(meta)
      }
      const incomingName = !item.key.fromMe
        ? item.verifiedBizName || item.pushName
        : undefined
      if (
        incomingName &&
        (!g.evoContacts[chatId]?.name || /^\d+$/.test(g.evoContacts[chatId].name))
      ) {
        g.evoContacts[chatId] = { ...g.evoContacts[chatId], name: incomingName }
      }
      if (!g.evoMessages[chatId]) g.evoMessages[chatId] = []
      const alreadySeen = Boolean(g.evoMessages[chatId].find((m) => m.id === parsed.id))
      if (!alreadySeen) {
        g.evoMessages[chatId].push(parsed)
      }

      const idx = g.evoChats.findIndex((c) => c.id === chatId)
      const readAt = Math.max(meta.readAt[chatId] || 0, g.evoReadAt[chatId] || 0)
      const isBeforeReadAt = readAt > 0 && parsed._ts > 0 && parsed._ts <= readAt
      if (idx >= 0) {
        const nextUnread =
          parsed.sender === 'me' || isBeforeReadAt
            ? 0
            : alreadySeen
            ? g.evoChats[idx].unreadCount || 0
            : (g.evoChats[idx].unreadCount || 0) + 1
        const currentChatName = g.evoChats[idx].name
        const updatedChatName =
          incomingName && (!currentChatName || /^\d+$/.test(currentChatName))
            ? incomingName
            : currentChatName
        g.evoChats[idx] = {
          ...g.evoChats[idx],
          name: updatedChatName,
          lastMessage: parsed.text,
          timestamp: parsed.timestamp,
          unreadCount: nextUnread,
          _ts: parsed._ts,
        }
      } else {
        g.evoChats.unshift({
          id: chatId,
          name: incomingName || g.evoContacts[chatId]?.name || chatId.split('@')[0],
          number: chatId.split('@')[0],
          avatar: g.evoContacts[chatId]?.avatar || null,
          lastMessage: parsed.text,
          timestamp: parsed.timestamp,
          unreadCount: parsed.sender === 'me' || isBeforeReadAt ? 0 : 1,
          online: false,
          isGroup: chatId.endsWith('@g.us'),
          archived: false,
          pinned: false,
          _ts: parsed._ts,
        })
      }

      g.evoEmitter.emit('message', { chatId, message: parsed })
    }
    g.evoEmitter.emit('chats_update')
    return
  }

  if (event === 'MESSAGES_UPDATE') {
    const items = Array.isArray(data) ? data : [data]
    const rank = { failed: 0, pending: 0, sent: 1, delivered: 2, read: 3 }
    for (const item of items) {
      const rawChatId = item?.key?.remoteJid || item?.remoteJid
      if (isIgnoredNoiseJid(rawChatId)) continue
      const chatId = toCanonicalChatId(rawChatId, item?.key?.remoteJidAlt)
      const msgId = item?.key?.id || item?.id
      if (!chatId || !msgId) continue

      // Suporte a edição de mensagem
      const editedText =
        item?.update?.message?.editedMessage?.message?.conversation ||
        item?.update?.message?.editedMessage?.message?.extendedTextMessage?.text ||
        item?.update?.editedMessage?.conversation ||
        null
      if (typeof editedText === 'string' && editedText.trim()) {
        void applyMessageEditInDb(instanceName, { externalId: msgId, newText: editedText })
        for (const linkedChatId of getAllLinkedJids(chatId)) {
          const msg = (g.evoMessages[linkedChatId] || []).find((m) => m.id === msgId)
          if (msg) msg.text = editedText
          g.evoEmitter.emit('message_edited', { chatId: linkedChatId, messageId: msgId, text: editedText })
        }
      }

      const st = item?.update?.status ?? item?.status
      if (st === undefined) continue
      const mapped = mapAckStatus(st, true)
      void updateMessageStatusMonotonic(instanceName, msgId, mapped)

      for (const linkedChatId of getAllLinkedJids(chatId)) {
        const msg = (g.evoMessages[linkedChatId] || []).find((m) => m.id === msgId)
        if (msg) {
          const curRank = rank[msg.status as keyof typeof rank] ?? 1
          if (mapped === 'failed' || rank[mapped] >= curRank) {
            msg.status = mapped
          }
        }
        const chatIdx = g.evoChats.findIndex((c) => c.id === linkedChatId)
        if (chatIdx >= 0 && g.evoChats[chatIdx].lastMessageFromMe) {
          const curChatRank = rank[g.evoChats[chatIdx].lastMessageStatus as keyof typeof rank] ?? 1
          if (mapped === 'failed' || rank[mapped] >= curChatRank) {
            g.evoChats[chatIdx].lastMessageStatus = mapped
          }
        }
        g.evoEmitter.emit('message_status', { chatId: linkedChatId, messageId: msgId, status: mapped })
      }
    }
    return
  }

  if (event === 'PRESENCE_UPDATE') {
    const rawChatId = data?.id || Object.keys(data?.presences || {})[0]
    if (!rawChatId) return
    const canonicalId = toCanonicalChatId(rawChatId)
    const entries = Object.values(data?.presences || {}) as any[]
    const presence =
      entries[0]?.lastKnownPresence || data?.lastKnownPresence || 'unavailable'

    const targetIds = getAllLinkedJids(canonicalId)
    for (const tid of targetIds) {
      if (!tid.endsWith('@g.us')) {
        if (presence === 'available' || presence === 'composing' || presence === 'recording') {
          g.evoOnlineUntil[tid] = Date.now() + 45000
        } else if (presence === 'unavailable') {
          delete g.evoOnlineUntil[tid]
        }
      }
      g.evoEmitter.emit('presence', { chatId: tid, presence })
    }
  }
}
