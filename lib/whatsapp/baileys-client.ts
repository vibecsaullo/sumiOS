import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  WASocket,
  downloadMediaMessage,
} from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import { EventEmitter } from 'events'
import path from 'path'
import pino from 'pino'
import fs from 'fs'
import QRCode from 'qrcode'
import { ChatMetaStore, WhatsAppReplyInfo } from './types'

const BASE_WPP_DIR = path.join(process.cwd(), '.wpp_auth')
const AUTH_DIR = path.join(BASE_WPP_DIR, 'session')
const CREDS_FILE_PATH = path.join(AUTH_DIR, 'creds.json')
const MEDIA_CACHE_DIR = path.join(BASE_WPP_DIR, 'media')
const META_FILE_PATH = path.join(BASE_WPP_DIR, 'meta.json')
const CACHE_FILE_PATH = path.join(BASE_WPP_DIR, 'cache.json')
const logger = pino({ level: 'silent' })

// Singleton global resiliente
const g = global as typeof global & {
  waSocket: WASocket | null
  waStatus: 'disconnected' | 'connecting' | 'connected'
  waQR: string | null
  waProfile: { name: string; number: string; connectedAt: string } | null
  waContactsMap: Record<string, string>
  waLidMap: Record<string, string>
  waAvatarsMap: Record<string, string>
  waChats: any[]
  waMessages: Record<string, any[]>
  waRawMessages: Record<string, any>
  waLastRawMessages: Record<string, { key: any; messageTimestamp: number }>
  waEmitter: EventEmitter
  waMeta: ChatMetaStore | null
  waCacheLoaded: boolean
  waCacheSaveTimer: ReturnType<typeof setTimeout> | null
  waHistoryFetchedAt: Record<string, number>
  waReconnectAttempts: number
  waReconnectTimer: ReturnType<typeof setTimeout> | null
  waConnectTimeout: ReturnType<typeof setTimeout> | null
  waConnectStartedAt: number
  waManualLogout: boolean
  waSyncRunning: boolean
  waAvatarCheckedAt: Record<string, number>
  waOnlineUntil: Record<string, number>
  waLastEventAt: number
}

g.waSocket = g.waSocket ?? null
g.waStatus = g.waStatus ?? 'disconnected'
g.waQR = g.waQR ?? null
g.waProfile = g.waProfile ?? null
g.waContactsMap = g.waContactsMap ?? {}
g.waLidMap = g.waLidMap ?? {}
g.waAvatarsMap = g.waAvatarsMap ?? {}
g.waChats = g.waChats ?? []
g.waMessages = g.waMessages ?? {}
g.waRawMessages = g.waRawMessages ?? {}
g.waLastRawMessages = g.waLastRawMessages ?? {}
if (!g.waEmitter) {
  g.waEmitter = new EventEmitter()
  g.waEmitter.setMaxListeners(50)
}
g.waMeta = g.waMeta ?? null
g.waCacheLoaded = g.waCacheLoaded ?? false
g.waCacheSaveTimer = g.waCacheSaveTimer ?? null
g.waHistoryFetchedAt = g.waHistoryFetchedAt ?? {}
g.waReconnectAttempts = g.waReconnectAttempts ?? 0
g.waReconnectTimer = g.waReconnectTimer ?? null
g.waConnectTimeout = g.waConnectTimeout ?? null
g.waConnectStartedAt = g.waConnectStartedAt ?? 0
g.waManualLogout = g.waManualLogout ?? false
g.waSyncRunning = g.waSyncRunning ?? false
g.waAvatarCheckedAt = g.waAvatarCheckedAt ?? {}
g.waOnlineUntil = g.waOnlineUntil ?? {}
g.waLastEventAt = g.waLastEventAt ?? Date.now()

function ensureDirs() {
  if (!fs.existsSync(BASE_WPP_DIR)) fs.mkdirSync(BASE_WPP_DIR, { recursive: true })
  if (!fs.existsSync(AUTH_DIR)) fs.mkdirSync(AUTH_DIR, { recursive: true })
  if (!fs.existsSync(MEDIA_CACHE_DIR)) fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true })
}

function hasSavedSessionOnDisk(): boolean {
  return fs.existsSync(CREDS_FILE_PATH)
}

function restoreProfileFromCredsIfMissing() {
  if (g.waProfile || !hasSavedSessionOnDisk()) return
  try {
    const raw = fs.readFileSync(CREDS_FILE_PATH, 'utf-8')
    const creds = JSON.parse(raw)
    if (creds?.me?.id) {
      g.waProfile = {
        name: creds.me.name || 'WhatsApp',
        number: `+${String(creds.me.id).split(':')[0].split('@')[0]}`,
        connectedAt: new Date().toLocaleDateString('pt-BR'),
      }
    }
  } catch {}
}

function loadLidMappingsFromSessionDir() {
  if (!fs.existsSync(AUTH_DIR)) return
  try {
    const files = fs.readdirSync(AUTH_DIR)
    for (const file of files) {
      if (!file.startsWith('lid-mapping-') || !file.endsWith('.json')) continue
      try {
        const content = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, file), 'utf-8'))
        const val = typeof content === 'string' ? content : null
        if (!val) continue
        if (file.endsWith('_reverse.json')) {
          const lidNum = file.replace('lid-mapping-', '').replace('_reverse.json', '')
          const lidJid = `${lidNum}@lid`
          const phoneJid = `${val.replace(/\D/g, '')}@s.whatsapp.net`
          linkLidAndPhone(lidJid, phoneJid)
        } else {
          const phoneNum = file.replace('lid-mapping-', '').replace('.json', '')
          const phoneJid = `${phoneNum.replace(/\D/g, '')}@s.whatsapp.net`
          const lidJid = `${val.replace(/\D/g, '')}@lid`
          linkLidAndPhone(lidJid, phoneJid)
        }
      } catch {}
    }
  } catch {}
}

// ─── 1. Carregamento Síncrono Sob Demanda (loadCacheFromDiskOnce) ────────────
export function loadCacheFromDiskOnce() {
  // Se já carregou e já tem conversas em memória, apenas garante o profile e limpa qualquer online residual sem TTL
  if (g.waCacheLoaded && g.waChats.length > 0) {
    restoreProfileFromCredsIfMissing()
    const nowMs = Date.now()
    for (const c of g.waChats) {
      c.isGroup = Boolean(c.isGroup || c.id?.endsWith('@g.us'))
      c.online = !c.isGroup && Boolean(g.waOnlineUntil[c.id] && g.waOnlineUntil[c.id] > nowMs)
    }
    return
  }
  g.waCacheLoaded = true
  ensureDirs()
  restoreProfileFromCredsIfMissing()
  loadLidMappingsFromSessionDir()

  if (!fs.existsSync(CACHE_FILE_PATH)) return
  try {
    const raw = fs.readFileSync(CACHE_FILE_PATH, 'utf-8')
    const data = JSON.parse(raw)
    if (data.contactsMap && typeof data.contactsMap === 'object') {
      g.waContactsMap = { ...data.contactsMap, ...g.waContactsMap }
    }
    if (data.lidMap && typeof data.lidMap === 'object') {
      g.waLidMap = { ...data.lidMap, ...g.waLidMap }
    }
    if (data.avatarsMap && typeof data.avatarsMap === 'object') {
      g.waAvatarsMap = { ...data.avatarsMap, ...g.waAvatarsMap }
    }
    if (Array.isArray(data.chats) && data.chats.length > 0 && g.waChats.length === 0) {
      g.waChats = data.chats.map((c: any) => ({
        ...c,
        online: false,
        isGroup: Boolean(c.isGroup || c.id?.endsWith('@g.us')),
      }))
    }
    if (data.messages && typeof data.messages === 'object') {
      for (const [cid, msgs] of Object.entries(data.messages)) {
        if (Array.isArray(msgs) && (!g.waMessages[cid] || g.waMessages[cid].length === 0)) {
          g.waMessages[cid] = msgs
        }
      }
    }
    if (data.rawMessages && typeof data.rawMessages === 'object') {
      g.waRawMessages = { ...data.rawMessages, ...g.waRawMessages }
    }
    if (data.lastRawMessages && typeof data.lastRawMessages === 'object') {
      g.waLastRawMessages = { ...data.lastRawMessages, ...g.waLastRawMessages }
    }
  } catch (err) {
    console.error('Erro ao carregar cache.json do WhatsApp:', err)
  }
}

// ─── 3. Proteção do cache.json contra sobrescrita vazia (Leve & Assíncrono) ───
export async function saveCacheToDisk() {
  // Nunca sobrescrever o cache.json se o cache ainda não foi carregado ou se g.waChats estiver vazio!
  if (!g.waCacheLoaded || g.waChats.length === 0) return

  ensureDirs()
  try {
    const trimmedMessages: Record<string, any[]> = {}
    for (const [cid, list] of Object.entries(g.waMessages)) {
      if (Array.isArray(list) && list.length > 0) {
        trimmedMessages[cid] = list.slice(-50)
      }
    }
    const rawKeys = Object.keys(g.waRawMessages).slice(-100)
    const trimmedRaw: Record<string, any> = {}
    for (const k of rawKeys) {
      trimmedRaw[k] = g.waRawMessages[k]
    }

    const sanitizedChats = g.waChats.map((c: any) => ({
      ...c,
      online: false,
      isGroup: Boolean(c.isGroup || c.id?.endsWith('@g.us')),
    }))

    const payload = {
      updatedAt: Date.now(),
      contactsMap: g.waContactsMap,
      lidMap: g.waLidMap,
      avatarsMap: g.waAvatarsMap,
      chats: sanitizedChats,
      messages: trimmedMessages,
      rawMessages: trimmedRaw,
      lastRawMessages: g.waLastRawMessages,
    }
    await fs.promises.writeFile(CACHE_FILE_PATH, JSON.stringify(payload), 'utf-8')
  } catch (err) {
    console.error('Erro ao salvar cache.json do WhatsApp:', err)
  }
}

export function scheduleSaveCacheToDisk() {
  if (!g.waCacheLoaded || g.waChats.length === 0) return
  if (g.waCacheSaveTimer) return
  g.waCacheSaveTimer = setTimeout(() => {
    g.waCacheSaveTimer = null
    void saveCacheToDisk()
  }, 2000)
}

// Carrega o cache imediatamente ao importar o módulo
loadCacheFromDiskOnce()

function storeRawMessage(msgId: string | undefined | null, rawObj: any) {
  if (!msgId || !rawObj) return
  g.waRawMessages[msgId] = rawObj
  const keys = Object.keys(g.waRawMessages)
  if (keys.length > 2000) {
    const excess = keys.slice(0, keys.length - 2000)
    for (const k of excess) {
      delete g.waRawMessages[k]
    }
  }
}

function linkLidAndPhone(idA: string | undefined | null, idB: string | undefined | null, name?: string) {
  if (!idA || !idB || idA === idB) return
  g.waLidMap[idA] = idB
  g.waLidMap[idB] = idA
  const bestName = name || g.waContactsMap[idA] || g.waContactsMap[idB]
  if (bestName) {
    g.waContactsMap[idA] = bestName
    g.waContactsMap[idB] = bestName
  }
}

export function loadMetaStore(): ChatMetaStore {
  if (g.waMeta) return g.waMeta
  ensureDirs()
  if (fs.existsSync(META_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(META_FILE_PATH, 'utf-8')
      const parsed = JSON.parse(raw)
      g.waMeta = {
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        lists: parsed.lists && typeof parsed.lists === 'object' ? parsed.lists : {},
        blocked: Array.isArray(parsed.blocked) ? parsed.blocked : [],
      }
      return g.waMeta
    } catch {}
  }
  g.waMeta = {
    favorites: [],
    lists: { 'Leads Quentes': [], Clientes: [] },
    blocked: [],
  }
  saveMetaStore(g.waMeta)
  return g.waMeta
}

export function saveMetaStore(meta: ChatMetaStore) {
  ensureDirs()
  g.waMeta = meta
  try {
    fs.writeFileSync(META_FILE_PATH, JSON.stringify(meta, null, 2), 'utf-8')
  } catch (err) {
    console.error('Erro ao salvar meta.json:', err)
  }
}

export function toUnixSeconds(ts: any): number {
  if (!ts) return 0
  const n = typeof ts === 'object' && ts?.low !== undefined ? ts.low : Number(ts)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n > 10000000000 ? Math.floor(n / 1000) : Math.floor(n)
}

function formatTime(epochSeconds: any): string {
  const sec = toUnixSeconds(epochSeconds)
  if (!sec) return ''
  return new Date(sec * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function formatChatTimestamp(epochSeconds: any): string {
  const sec = toUnixSeconds(epochSeconds)
  if (!sec) return ''
  const date = new Date(sec * 1000)
  const now = new Date()

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const yesterdayStart = todayStart - 86400 * 1000
  const msgTime = date.getTime()

  if (msgTime >= todayStart) {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  }
  if (msgTime >= yesterdayStart) {
    return 'Ontem'
  }
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function sortChatsList(chats: any[]): any[] {
  return chats.sort((a: any, b: any) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
    if (pinDiff !== 0) return pinDiff
    return (b._ts || 0) - (a._ts || 0)
  })
}

export function mapWaStatus(
  waStatus: number | string | null | undefined,
  fromMe: boolean
): 'pending' | 'sent' | 'delivered' | 'read' {
  if (!fromMe) return 'delivered'
  if (typeof waStatus === 'string') {
    switch (waStatus) {
      case 'PENDING':
      case 'ERROR':
        return 'pending'
      case 'SERVER_ACK':
        return 'sent'
      case 'DELIVERY_ACK':
        return 'delivered'
      case 'READ':
      case 'PLAYED':
        return 'read'
      default:
        return 'sent'
    }
  }
  switch (waStatus) {
    case 0:
    case 1:
      return 'pending'
    case 2:
      return 'sent'
    case 3:
      return 'delivered'
    case 4:
    case 5:
      return 'read'
    default:
      return 'sent'
  }
}

function unwrapMessage(message: any): any {
  if (!message) return null
  return (
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message ||
    message
  )
}

function extractText(message: any): string {
  const inner = unwrapMessage(message)
  if (!inner) return ''
  return (
    inner.conversation ||
    inner.extendedTextMessage?.text ||
    inner.imageMessage?.caption ||
    inner.videoMessage?.caption ||
    (inner.audioMessage?.ptt ? '🎤 Áudio' : inner.audioMessage ? '🎵 Áudio' : '') ||
    (inner.documentMessage ? `📎 ${inner.documentMessage.fileName || 'Documento'}` : '') ||
    (inner.stickerMessage ? '🎨 Figurinha' : '') ||
    (inner.locationMessage ? '📍 Localização' : '') ||
    (inner.contactMessage ? `👤 Contato compartilhado` : '') ||
    '[Mensagem]'
  )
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

function extractReplyInfo(message: any, key?: any): WhatsAppReplyInfo | null {
  const inner = unwrapMessage(message)
  if (!inner) return null
  const contextInfo =
    inner.extendedTextMessage?.contextInfo ||
    inner.imageMessage?.contextInfo ||
    inner.videoMessage?.contextInfo ||
    inner.audioMessage?.contextInfo ||
    inner.documentMessage?.contextInfo ||
    inner.stickerMessage?.contextInfo

  const quoted = contextInfo?.quotedMessage
  if (!quoted) return null

  const quotedText = extractText(quoted)
  const stanzaId: string | undefined = contextInfo?.stanzaId || undefined
  const participant: string | undefined = contextInfo?.participant
  const remoteJid: string | undefined = key?.remoteJid
  const myNum = g.waProfile?.number?.replace(/\D/g, '')
  const myLid = (g.waSocket?.user as any)?.lid?.split(':')[0]?.split('@')[0]

  let senderName: string | undefined

  // 1. Verificar se a mensagem citada existe no nosso cache (stanzaId)
  if (stanzaId) {
    const rawQuoted = g.waRawMessages[stanzaId]
    if (rawQuoted?.key) {
      if (rawQuoted.key.fromMe) {
        senderName = 'Você'
      } else if (remoteJid && !remoteJid.endsWith('@g.us')) {
        senderName = resolveChatDisplayName(remoteJid)
      }
    } else if (remoteJid) {
      const mapped = g.waLidMap[remoteJid]
      const list = [
        ...(g.waMessages[remoteJid] || []),
        ...(mapped ? g.waMessages[mapped] || [] : []),
      ]
      const foundMsg = list.find((m: any) => m.id === stanzaId)
      if (foundMsg) {
        senderName =
          foundMsg.sender === 'me'
            ? 'Você'
            : resolveChatDisplayName(remoteJid)
      }
    }
  }

  // 2. Se ainda não resolveu, verificar o participant do contextInfo
  if (!senderName && participant) {
    const partNum = participant.split('@')[0].split(':')[0]
    const mappedPart = g.waLidMap[participant]?.split('@')[0]?.split(':')[0]
    if (
      (myNum && (partNum === myNum || mappedPart === myNum)) ||
      (myLid && (partNum === myLid || mappedPart === myLid))
    ) {
      senderName = 'Você'
    } else {
      senderName = resolveChatDisplayName(participant, partNum)
    }
  }

  // 3. Fallback para chat privado 1-a-1 (nunca deixar sem nome)
  if (!senderName && remoteJid) {
    senderName = resolveChatDisplayName(remoteJid)
  }

  return {
    id: stanzaId,
    text: quotedText || '[Mensagem citada]',
    senderName: senderName || 'Contato',
  }
}

function parseMsg(key: any, message: any, timestamp?: any, rawStatus?: any) {
  const mediaType = getMediaType(message)
  const text = extractText(message)
  const inner = unwrapMessage(message)
  const fileName = inner?.documentMessage?.fileName || null
  const numTs = toUnixSeconds(timestamp) || Math.floor(Date.now() / 1000)
  const fromMe = Boolean(key?.fromMe)
  const replyTo = extractReplyInfo(message, key)

  return {
    id: key.id,
    chatId: key.remoteJid,
    sender: fromMe ? 'me' : 'client',
    text,
    mediaType,
    fileName,
    replyTo,
    timestamp: formatTime(numTs),
    _ts: numTs,
    status: mapWaStatus(rawStatus, fromMe),
  }
}

function isValidChatJid(jid: string | undefined | null): boolean {
  if (!jid || jid === 'status@broadcast') return false
  return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@g.us') || jid.endsWith('@lid')
}

function resolveChatDisplayName(jid: string, fallbackName?: string): string {
  const mapped = g.waLidMap[jid]
  return (
    g.waContactsMap[jid] ||
    (mapped ? g.waContactsMap[mapped] : undefined) ||
    fallbackName ||
    (mapped && mapped.endsWith('@s.whatsapp.net') ? mapped.split('@')[0] : jid.split('@')[0])
  )
}

function resolveChatPhoneNumber(jid: string, fallbackNumber?: string): string {
  if (jid.endsWith('@s.whatsapp.net')) return jid.split('@')[0]
  const mapped = g.waLidMap[jid]
  if (mapped && mapped.endsWith('@s.whatsapp.net')) return mapped.split('@')[0]
  return fallbackNumber || jid.split('@')[0]
}

function isSamePhoneIgnoringNinthDigit(numA: string, numB: string): boolean {
  const a = numA.replace(/\D/g, '')
  const b = numB.replace(/\D/g, '')
  if (!a || !b || a.length < 8 || b.length < 8) return false
  if (a === b) return true
  const last8A = a.slice(-8)
  const last8B = b.slice(-8)
  if (last8A !== last8B) return false
  const dddA = a.startsWith('55') && a.length >= 12 ? a.slice(2, 4) : a.length >= 10 ? a.slice(0, 2) : ''
  const dddB = b.startsWith('55') && b.length >= 12 ? b.slice(2, 4) : b.length >= 10 ? b.slice(0, 2) : ''
  if (dddA && dddB && dddA !== dddB) return false
  return true
}

export function getEmitter(): EventEmitter {
  return g.waEmitter
}

// ─── 2. Auto-reconexão silenciosa em getStatus() e getChats() ────────────────
export function getStatus() {
  loadCacheFromDiskOnce()
  if (g.waStatus === 'disconnected' && hasSavedSessionOnDisk()) {
    startConnection().catch(() => {})
  }
  const unreadTotal = (g.waChats || [])
    .filter((c: any) => !c.archived)
    .reduce((acc: number, c: any) => acc + (c.unreadCount || 0), 0)

  // Se houver sessão salva e o socket estiver apenas reconectando sem QR novo, manter experiência contínua
  const effectiveStatus =
    g.waStatus !== 'connected' && !g.waQR && hasSavedSessionOnDisk() && g.waChats.length > 0
      ? 'connected'
      : g.waStatus

  return {
    status: effectiveStatus,
    rawStatus: g.waStatus,
    qr: g.waQR,
    profile: g.waProfile,
    unreadTotal,
    hasCachedChats: g.waChats.length > 0,
  }
}

export function getSocket() {
  return g.waSocket
}

export function getContacts() {
  loadCacheFromDiskOnce()
  if (g.waStatus === 'disconnected' && hasSavedSessionOnDisk()) {
    startConnection().catch(() => {})
  }
  const seen = new Set<string>()
  const result: Array<{
    id: string
    name: string
    number: string
    avatar: string | null
    isGroup: boolean
  }> = []

  const allEntries: Array<[string, string]> = [
    ...Object.entries(g.waContactsMap),
    ...g.waChats.map((c: any): [string, string] => [c.id, c.name || c.id.split('@')[0]]),
  ]

  for (const [id, rawName] of allEntries) {
    if (!isValidChatJid(id)) continue
    const mapped = g.waLidMap[id]
    const canonicalId =
      g.waChats.some((c: any) => c.id === id)
        ? id
        : mapped && g.waChats.some((c: any) => c.id === mapped)
        ? mapped
        : id

    if (seen.has(canonicalId)) continue
    seen.add(canonicalId)

    const name = resolveChatDisplayName(canonicalId, rawName)
    const number = resolveChatPhoneNumber(canonicalId)
    const avatar =
      g.waAvatarsMap[canonicalId] || (mapped ? g.waAvatarsMap[mapped] : null) || null

    result.push({
      id: canonicalId,
      name,
      number,
      avatar,
      isGroup: canonicalId.endsWith('@g.us'),
    })
  }

  return result
}

export function getChats() {
  loadCacheFromDiskOnce()
  if (g.waStatus === 'disconnected' && hasSavedSessionOnDisk()) {
    startConnection().catch(() => {})
  }
  const meta = loadMetaStore()
  const nowMs = Date.now()
  const nowSec = Math.floor(nowMs / 1000)

  const enriched = g.waChats.map(c => {
    const ts = toUnixSeconds(c._ts)
    const muteEnd = toUnixSeconds(c.muteEndTime)
    const mapped = g.waLidMap[c.id]
    const isGroup = Boolean(c.isGroup || c.id.endsWith('@g.us'))
    const isOnline =
      !isGroup &&
      Boolean(
        (g.waOnlineUntil[c.id] && g.waOnlineUntil[c.id] > nowMs) ||
          (mapped && g.waOnlineUntil[mapped] && g.waOnlineUntil[mapped] > nowMs)
      )
    const memberLists = Object.entries(meta.lists)
      .filter(
        ([, ids]) =>
          Array.isArray(ids) && (ids.includes(c.id) || (mapped && ids.includes(mapped)))
      )
      .map(([listName]) => listName)

    return {
      ...c,
      name: resolveChatDisplayName(c.id, c.name),
      number: resolveChatPhoneNumber(c.id, c.number),
      avatar: g.waAvatarsMap[c.id] || (mapped ? g.waAvatarsMap[mapped] : null) || null,
      _ts: ts,
      timestamp: ts ? formatChatTimestamp(ts) : c.timestamp || '',
      isGroup,
      online: isOnline,
      archived: Boolean(c.archived),
      pinned: Boolean(c.pinned),
      muteEndTime: muteEnd,
      muted: muteEnd > nowSec,
      isFavorite: meta.favorites.includes(c.id) || Boolean(mapped && meta.favorites.includes(mapped)),
      isBlocked: meta.blocked.includes(c.id) || Boolean(mapped && meta.blocked.includes(mapped)),
      lists: memberLists,
    }
  })

  return sortChatsList(enriched)
}

export function getMetaLists(): string[] {
  const meta = loadMetaStore()
  return Object.keys(meta.lists)
}

export function getMessages(chatId: string) {
  loadCacheFromDiskOnce()
  if (g.waSocket && g.waStatus === 'connected' && chatId && !chatId.endsWith('@g.us')) {
    g.waSocket.presenceSubscribe(chatId).catch(() => {})
    const mapped = g.waLidMap[chatId]
    if (mapped && !mapped.endsWith('@g.us')) {
      g.waSocket.presenceSubscribe(mapped).catch(() => {})
    }
  }

  const directList = g.waMessages[chatId] || []
  const mappedId = g.waLidMap[chatId]
  const mappedList = mappedId && mappedId !== chatId ? g.waMessages[mappedId] || [] : []

  const phoneNum = resolveChatPhoneNumber(chatId)
  const extraLists: any[][] = []
  if (phoneNum && phoneNum.length >= 8 && !chatId.endsWith('@g.us')) {
    for (const [k, msgs] of Object.entries(g.waMessages)) {
      if (k === chatId || k === mappedId || k.endsWith('@g.us')) continue
      const kPhone = resolveChatPhoneNumber(k)
      if (isSamePhoneIgnoringNinthDigit(phoneNum, kPhone)) {
        extraLists.push(msgs)
      }
    }
  }

  const combined = [...directList]
  const seen = new Set(combined.map(m => m.id))

  for (const list of [mappedList, ...extraLists]) {
    for (const m of list) {
      if (!seen.has(m.id)) {
        seen.add(m.id)
        combined.push(m)
      }
    }
  }

  const sorted = combined.sort((a, b) => (a._ts || 0) - (b._ts || 0)).slice(-500)

  // Auto-puxar histórico antigo se a conversa tiver poucas mensagens (< 25)
  if (
    g.waSocket &&
    g.waStatus === 'connected' &&
    sorted.length > 0 &&
    sorted.length < 25
  ) {
    const lastTry = g.waHistoryFetchedAt[chatId] || 0
    if (Date.now() - lastTry > 15000) {
      g.waHistoryFetchedAt[chatId] = Date.now()
      fetchOlderMessages(chatId, 50).catch(() => {})
    }
  }

  return sorted
}

export async function fetchOlderMessages(chatId: string, count = 50): Promise<boolean> {
  loadCacheFromDiskOnce()
  if (!g.waSocket || g.waStatus !== 'connected' || !chatId) return false

  const directList = g.waMessages[chatId] || []
  const mappedId = g.waLidMap[chatId]
  const mappedList = mappedId && mappedId !== chatId ? g.waMessages[mappedId] || [] : []
  const allMsgs = [...directList, ...mappedList].sort(
    (a, b) => (a._ts || 0) - (b._ts || 0)
  )

  if (allMsgs.length === 0) return false

  // Encontrar a mensagem mais antiga válida (que não seja otimista temp-/sent-)
  const oldestMsg =
    allMsgs.find(
      (m: any) => m.id && !String(m.id).startsWith('temp-') && !String(m.id).startsWith('sent-')
    ) || allMsgs[0]

  if (!oldestMsg || !oldestMsg.id) return false

  const rawEntry = g.waRawMessages[oldestMsg.id]
  const oldestKey = rawEntry?.key || {
    remoteJid: oldestMsg.chatId || chatId,
    fromMe: oldestMsg.sender === 'me',
    id: oldestMsg.id,
  }

  const tsSec = toUnixSeconds(oldestMsg._ts) || Math.floor(Date.now() / 1000)
  const oldestTsMs = tsSec * 1000

  try {
    await g.waSocket.fetchMessageHistory(count, oldestKey, oldestTsMs)
    return true
  } catch (err) {
    console.error('Erro ao buscar histórico antigo via fetchMessageHistory:', err)
    return false
  }
}

export function getRawMessage(msgId: string) {
  loadCacheFromDiskOnce()
  return g.waRawMessages[msgId] || null
}

// ─── Resolução Inteligente de Contato e Conversa Existente (9º dígito + @lid) ───
export async function resolveExistingChatId(inputNumberOrJid: string): Promise<{
  chatId: string
  name: string
  number: string
  avatar: string | null
  found: boolean
}> {
  loadCacheFromDiskOnce()
  const raw = (inputNumberOrJid || '').trim()
  if (raw.endsWith('@g.us')) {
    const existingGrp = g.waChats.find((c: any) => c.id === raw)
    return {
      chatId: raw,
      name: resolveChatDisplayName(raw, existingGrp?.name || 'Grupo'),
      number: raw.split('@')[0],
      avatar: g.waAvatarsMap[raw] || null,
      found: Boolean(existingGrp),
    }
  }

  const cleanDigits = raw.split('@')[0].replace(/\D/g, '')
  const normalizedDigits =
    cleanDigits.length === 10 || cleanDigits.length === 11
      ? `55${cleanDigits}`
      : cleanDigits

  let officialJid = raw.includes('@') ? raw : `${normalizedDigits}@s.whatsapp.net`
  let officialLid: string | null = g.waLidMap[officialJid] || null

  if (g.waSocket && g.waStatus === 'connected' && normalizedDigits.length >= 8) {
    try {
      const results = await g.waSocket.onWhatsApp(normalizedDigits)
      const check: any = Array.isArray(results) ? results[0] : undefined
      if (check?.exists && check.jid) {
        officialJid = check.jid
        if (check.lid) {
          officialLid = check.lid
          linkLidAndPhone(officialJid, check.lid)
        }
      }
    } catch {}
  }

  if (!officialLid && g.waLidMap[officialJid]) {
    officialLid = g.waLidMap[officialJid]
  }

  const candidateDigits = officialJid.split('@')[0].replace(/\D/g, '') || normalizedDigits

  let matchedChat = g.waChats.find(
    (c: any) =>
      c.id === officialJid ||
      (officialLid && c.id === officialLid) ||
      c.id === raw ||
      (g.waLidMap[c.id] && (g.waLidMap[c.id] === officialJid || g.waLidMap[c.id] === officialLid))
  )

  if (!matchedChat && candidateDigits.length >= 8) {
    matchedChat = g.waChats.find((c: any) => {
      if (c.id.endsWith('@g.us')) return false
      const cPhone = resolveChatPhoneNumber(c.id, c.number)
      return isSamePhoneIgnoringNinthDigit(candidateDigits, cPhone)
    })
  }

  let matchedContactJid: string | null = null
  let matchedContactName: string | null = null

  for (const [cid, cname] of Object.entries(g.waContactsMap)) {
    if (cid.endsWith('@g.us')) continue
    const cPhone = resolveChatPhoneNumber(cid)
    if (
      cid === officialJid ||
      cid === officialLid ||
      isSamePhoneIgnoringNinthDigit(candidateDigits, cPhone)
    ) {
      matchedContactJid = cid
      matchedContactName = cname
      break
    }
  }

  if (matchedChat) {
    linkLidAndPhone(matchedChat.id, officialJid, matchedContactName || matchedChat.name)
    if (officialLid) linkLidAndPhone(matchedChat.id, officialLid, matchedContactName || matchedChat.name)

    const finalId = matchedChat.id
    return {
      chatId: finalId,
      name: resolveChatDisplayName(finalId, matchedContactName || matchedChat.name),
      number: resolveChatPhoneNumber(finalId, candidateDigits),
      avatar:
        g.waAvatarsMap[finalId] ||
        g.waAvatarsMap[officialJid] ||
        (officialLid ? g.waAvatarsMap[officialLid] : null) ||
        null,
      found: true,
    }
  }

  const targetChatId =
    matchedContactJid && g.waMessages[matchedContactJid] ? matchedContactJid : officialJid

  if (matchedContactJid && matchedContactName) {
    linkLidAndPhone(targetChatId, matchedContactJid, matchedContactName)
  }

  return {
    chatId: targetChatId,
    name: resolveChatDisplayName(targetChatId, matchedContactName || `+${candidateDigits}`),
    number: resolveChatPhoneNumber(targetChatId, candidateDigits),
    avatar: g.waAvatarsMap[targetChatId] || null,
    found: Boolean(matchedContactJid),
  }
}

export async function ensureConnectedIfSessionExists(timeoutMs = 5000): Promise<boolean> {
  if (g.waStatus === 'connected' && g.waSocket) return true
  if (!hasSavedSessionOnDisk()) return false

  startConnection().catch(() => {})

  return await new Promise<boolean>((resolve) => {
    if (g.waStatus === 'connected' && g.waSocket) {
      resolve(true)
      return
    }
    const timer = setTimeout(() => {
      g.waEmitter.off('status', onStatus)
      resolve(g.waStatus === 'connected' && Boolean(g.waSocket))
    }, timeoutMs)

    const onStatus = () => {
      if (g.waStatus === 'connected' && g.waSocket) {
        clearTimeout(timer)
        g.waEmitter.off('status', onStatus)
        resolve(true)
      }
    }
    g.waEmitter.on('status', onStatus)
  })
}

async function fetchAvatarWithTimeout(
  sock: WASocket,
  jid: string,
  timeoutMs = 2000
): Promise<boolean> {
  g.waAvatarCheckedAt[jid] = Date.now()
  try {
    const url = await Promise.race([
      sock.profilePictureUrl(jid, 'image'),
      new Promise<undefined>((_, reject) =>
        setTimeout(() => reject(new Error('avatar_timeout')), timeoutMs)
      ),
    ])
    if (url) {
      g.waAvatarsMap[jid] = url
      return true
    }
  } catch {}
  return false
}

export async function runBackgroundSync(): Promise<void> {
  if (g.waSyncRunning) return
  g.waSyncRunning = true

  try {
    if (g.waStatus !== 'connected' && hasSavedSessionOnDisk()) {
      await ensureConnectedIfSessionExists(4000)
    }

    const sock = g.waSocket
    if (!sock || g.waStatus !== 'connected') return

    // 1. Buscar todos os grupos participantes em background (com timeout de 6s)
    try {
      const groups = await Promise.race([
        sock.groupFetchAllParticipating(),
        new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('groups_timeout')), 6000)
        ),
      ])
      if (groups && typeof groups === 'object') {
        g.waLastEventAt = Date.now()
        const existingMap = new Map(g.waChats.map((c: any) => [c.id, c]))
        for (const [groupId, meta] of Object.entries(groups) as Array<[string, any]>) {
          if (groupId && meta?.subject) {
            g.waContactsMap[groupId] = meta.subject
          }
          if (Array.isArray(meta?.participants)) {
            for (const p of meta.participants) {
              const pId = p?.id
              const pLid = p?.lid
              const pPhone = p?.phoneNumber
              if (pId && pLid) linkLidAndPhone(pId, pLid)
              if (pId && pPhone) linkLidAndPhone(pId, pPhone)
              if (pLid && pPhone) linkLidAndPhone(pLid, pPhone)
            }
          }
          if (groupId && !existingMap.has(groupId)) {
            const creationTs = toUnixSeconds(meta?.subjectTime || meta?.creation)
            g.waChats.push({
              id: groupId,
              name: meta?.subject || 'Grupo',
              number: groupId.split('@')[0],
              lastMessage: '',
              timestamp: creationTs ? formatChatTimestamp(creationTs) : '',
              unreadCount: 0,
              online: false,
              isGroup: true,
              archived: false,
              pinned: false,
              muteEndTime: 0,
              _ts: creationTs,
            })
          }
        }

        for (const chat of g.waChats) {
          chat.name = resolveChatDisplayName(chat.id, chat.name)
          chat.number = resolveChatPhoneNumber(chat.id, chat.number)
        }
        g.waChats = sortChatsList(g.waChats)
        g.waEmitter.emit('chats_update')
      }
    } catch {
      // Socket zumbi detectado durante o sync em background (timeout de 6s ou erro no socket)
      if (hasSavedSessionOnDisk() && g.waStatus === 'connected') {
        await restartSocketKeepSession()
        return
      }
    }

    // 2. Buscar fotos de perfil em lotes de 5 em paralelo com timeout de 2s e cache negativo de 1h
    const now = Date.now()
    const ONE_HOUR_MS = 3600 * 1000
    const missingAvatars = g.waChats
      .filter(
        (c: any) =>
          !g.waAvatarsMap[c.id] &&
          now - (g.waAvatarCheckedAt[c.id] || 0) > ONE_HOUR_MS
      )
      .slice(0, 20)

    let updatedAvatars = false
    for (let i = 0; i < missingAvatars.length; i += 5) {
      if (!g.waSocket || g.waStatus !== 'connected') break
      const batch = missingAvatars.slice(i, i + 5)
      const results = await Promise.allSettled(
        batch.map((c: any) => fetchAvatarWithTimeout(sock, c.id, 2000))
      )
      if (results.some((r) => r.status === 'fulfilled' && r.value === true)) {
        updatedAvatars = true
      }
    }

    if (updatedAvatars) {
      g.waEmitter.emit('chats_update')
    }
    scheduleSaveCacheToDisk()
  } finally {
    g.waSyncRunning = false
  }
}

// ─── Sincronização + Detecção Automática de Socket Zumbi ─────────────────────
export async function forceSync() {
  loadCacheFromDiskOnce()
  loadLidMappingsFromSessionDir()

  for (const chat of g.waChats) {
    chat.name = resolveChatDisplayName(chat.id, chat.name)
    chat.number = resolveChatPhoneNumber(chat.id, chat.number)
  }

  g.waChats = sortChatsList(g.waChats)
  scheduleSaveCacheToDisk()
  g.waEmitter.emit('chats_update')

  // Verificar saúde do socket: se estiver desconectado ou sem resposta/eventos há > 3 min, testar ping real
  if (hasSavedSessionOnDisk()) {
    if (g.waStatus !== 'connected' || !g.waSocket) {
      await restartSocketKeepSession()
    } else {
      const idleMs = Date.now() - (g.waLastEventAt || 0)
      if (idleMs > 180000) {
        try {
          await Promise.race([
            g.waSocket.groupFetchAllParticipating(),
            new Promise<null>((_, reject) =>
              setTimeout(() => reject(new Error('zombie_socket_timeout')), 6000)
            ),
          ])
          g.waLastEventAt = Date.now()
        } catch {
          await restartSocketKeepSession()
        }
      }
    }
  }

  // Disparar sincronização pesada (grupos + fotos de perfil + ping de saúde) em background sem bloquear a resposta!
  void runBackgroundSync()

  return {
    success: true,
    chatsCount: g.waChats.length,
    contactsCount: Object.keys(g.waContactsMap).length,
  }
}

export async function performChatAction(chatId: string, action: string, payload?: any) {
  loadCacheFromDiskOnce()
  const meta = loadMetaStore()
  const lastMsg = g.waLastRawMessages[chatId]
  const lastMessages = lastMsg
    ? [{ key: lastMsg.key, messageTimestamp: lastMsg.messageTimestamp }]
    : []

  const chatIdx = g.waChats.findIndex((c: any) => c.id === chatId)

  switch (action) {
    case 'markRead': {
      if (g.waSocket && lastMessages.length > 0) {
        try {
          await g.waSocket.chatModify({ markRead: true, lastMessages }, chatId)
        } catch {}
      }
      if (chatIdx >= 0) g.waChats[chatIdx].unreadCount = 0
      break
    }
    case 'markUnread': {
      if (g.waSocket && lastMessages.length > 0) {
        try {
          await g.waSocket.chatModify({ markRead: false, lastMessages }, chatId)
        } catch {}
      }
      if (chatIdx >= 0) g.waChats[chatIdx].unreadCount = Math.max(1, g.waChats[chatIdx].unreadCount || 1)
      break
    }
    case 'archive': {
      if (g.waSocket && lastMessages.length > 0) {
        try {
          await g.waSocket.chatModify({ archive: true, lastMessages }, chatId)
        } catch {}
      }
      if (chatIdx >= 0) g.waChats[chatIdx].archived = true
      break
    }
    case 'unarchive': {
      if (g.waSocket && lastMessages.length > 0) {
        try {
          await g.waSocket.chatModify({ archive: false, lastMessages }, chatId)
        } catch {}
      }
      if (chatIdx >= 0) g.waChats[chatIdx].archived = false
      break
    }
    case 'mute': {
      const durationMs = Number(payload?.durationMs) || 8 * 60 * 60 * 1000
      const muteUntilMs = Date.now() + durationMs
      const muteUntilSec = Math.floor(muteUntilMs / 1000)
      if (g.waSocket) {
        try {
          await g.waSocket.chatModify({ mute: muteUntilMs }, chatId)
        } catch {}
      }
      if (chatIdx >= 0) {
        g.waChats[chatIdx].muteEndTime = muteUntilSec
        g.waChats[chatIdx].muted = true
      }
      break
    }
    case 'unmute': {
      if (g.waSocket) {
        try {
          await g.waSocket.chatModify({ mute: null }, chatId)
        } catch {}
      }
      if (chatIdx >= 0) {
        g.waChats[chatIdx].muteEndTime = 0
        g.waChats[chatIdx].muted = false
      }
      break
    }
    case 'clear': {
      g.waMessages[chatId] = []
      const mapped = g.waLidMap[chatId]
      if (mapped) g.waMessages[mapped] = []
      if (chatIdx >= 0) {
        g.waChats[chatIdx].lastMessage = ''
      }
      break
    }
    case 'delete': {
      if (g.waSocket && lastMessages.length > 0) {
        try {
          await g.waSocket.chatModify({ delete: true, lastMessages }, chatId)
        } catch {}
      }
      g.waChats = g.waChats.filter((c: any) => c.id !== chatId)
      delete g.waMessages[chatId]
      break
    }
    case 'block': {
      if (g.waSocket && !chatId.endsWith('@g.us')) {
        try {
          await g.waSocket.updateBlockStatus(chatId, 'block')
        } catch {}
      }
      if (!meta.blocked.includes(chatId)) {
        meta.blocked.push(chatId)
        saveMetaStore(meta)
      }
      break
    }
    case 'unblock': {
      if (g.waSocket && !chatId.endsWith('@g.us')) {
        try {
          await g.waSocket.updateBlockStatus(chatId, 'unblock')
        } catch {}
      }
      meta.blocked = meta.blocked.filter(id => id !== chatId)
      saveMetaStore(meta)
      break
    }
    case 'toggleFavorite': {
      if (meta.favorites.includes(chatId)) {
        meta.favorites = meta.favorites.filter(id => id !== chatId)
      } else {
        meta.favorites.push(chatId)
      }
      saveMetaStore(meta)
      break
    }
    case 'assignList': {
      const listName = (payload?.listName || '').trim()
      if (listName) {
        if (!meta.lists[listName]) {
          meta.lists[listName] = []
        }
        if (chatId) {
          if (meta.lists[listName].includes(chatId)) {
            meta.lists[listName] = meta.lists[listName].filter(id => id !== chatId)
          } else {
            meta.lists[listName].push(chatId)
          }
        }
        saveMetaStore(meta)
      }
      break
    }
    default:
      break
  }

  sortChatsList(g.waChats)
  scheduleSaveCacheToDisk()
  g.waEmitter.emit('chats_update')
  return { success: true }
}

export async function sendMessage(
  to: string,
  text: string,
  attachmentBase64?: string,
  attachmentName?: string,
  mimeType?: string,
  quotedMessageId?: string
) {
  loadCacheFromDiskOnce()
  if ((g.waStatus !== 'connected' || !g.waSocket) && hasSavedSessionOnDisk()) {
    await ensureConnectedIfSessionExists(5000)
  }
  if (!g.waSocket || g.waStatus !== 'connected') {
    throw new Error('WhatsApp reconectando... Aguarde alguns segundos e tente novamente.')
  }

  const originalTo = to.trim()
  let jid = originalTo

  if (!jid.includes('@')) {
    const cleanNum = jid.replace(/\D/g, '')
    const normalizedNum =
      cleanNum.length === 10 || cleanNum.length === 11 ? `55${cleanNum}` : cleanNum
    jid = `${normalizedNum}@s.whatsapp.net`
  } else if (jid.endsWith('@s.whatsapp.net')) {
    const cleanNum = jid.split('@')[0].replace(/\D/g, '')
    const normalizedNum =
      cleanNum.length === 10 || cleanNum.length === 11 ? `55${cleanNum}` : cleanNum
    jid = `${normalizedNum}@s.whatsapp.net`
  }

  if (jid.endsWith('@s.whatsapp.net')) {
    try {
      const results = await g.waSocket.onWhatsApp(jid.split('@')[0])
      const check: any = Array.isArray(results) ? results[0] : undefined
      if (check?.exists && check.jid) {
        jid = check.jid
        if (check.lid) {
          linkLidAndPhone(check.jid, check.lid)
        }
      }
    } catch {}
  }

  const quotedRaw = quotedMessageId ? g.waRawMessages[quotedMessageId] : undefined
  const sendOpts = quotedRaw ? { quoted: quotedRaw } : undefined

  let sentMsg: any = null
  if (attachmentBase64) {
    const buffer = Buffer.from(attachmentBase64.split(',')[1] || attachmentBase64, 'base64')
    if (mimeType?.startsWith('image/')) {
      sentMsg = await g.waSocket.sendMessage(jid, { image: buffer, caption: text }, sendOpts)
    } else if (mimeType?.startsWith('audio/')) {
      sentMsg = await g.waSocket.sendMessage(
        jid,
        { audio: buffer, ptt: true, mimetype: mimeType },
        sendOpts
      )
    } else {
      sentMsg = await g.waSocket.sendMessage(
        jid,
        {
          document: buffer,
          mimetype: mimeType || 'application/octet-stream',
          fileName: attachmentName || 'arquivo',
          caption: text || undefined,
        },
        sendOpts
      )
    }
  } else {
    sentMsg = await g.waSocket.sendMessage(jid, { text }, sendOpts)
  }

  const nowTs = Math.floor(Date.now() / 1000)
  const remoteJid = sentMsg?.key?.remoteJid || jid
  const msgKey = sentMsg?.key || {
    id: `sent-${Date.now()}`,
    remoteJid,
    fromMe: true,
  }
  const msgContent = sentMsg?.message || { conversation: text }

  let manualReplyTo: WhatsAppReplyInfo | null = null
  if (quotedRaw?.message) {
    const qFromMe = Boolean(quotedRaw?.key?.fromMe)
    manualReplyTo = {
      id: quotedMessageId,
      text: extractText(quotedRaw.message),
      senderName: qFromMe ? 'Você' : resolveChatDisplayName(remoteJid),
    }
  }

  const parsed = {
    ...parseMsg(msgKey, msgContent, nowTs, sentMsg?.status ?? 2),
    replyTo: extractReplyInfo(msgContent) || manualReplyTo,
    _ts: nowTs,
  }

  if (sentMsg?.key?.id) {
    storeRawMessage(sentMsg.key.id, sentMsg)
  }

  const existingChat = g.waChats.find(
    (c: any) =>
      c.id === originalTo ||
      c.id === remoteJid ||
      c.id === jid ||
      g.waLidMap[c.id] === remoteJid ||
      (!c.id.endsWith('@g.us') &&
        isSamePhoneIgnoringNinthDigit(
          resolveChatPhoneNumber(c.id, c.number),
          resolveChatPhoneNumber(remoteJid)
        ))
  )

  const chatJid = existingChat
    ? existingChat.id
    : originalTo.includes('@') && g.waChats.some(c => c.id === originalTo)
    ? originalTo
    : remoteJid

  const targetJids = Array.from(
    new Set([chatJid, remoteJid, jid, originalTo.includes('@') ? originalTo : jid])
  )

  for (const targetJid of targetJids) {
    if (!g.waMessages[targetJid]) g.waMessages[targetJid] = []
    if (!g.waMessages[targetJid].find((m: any) => m.id === parsed.id)) {
      g.waMessages[targetJid].push({ ...parsed, chatId: targetJid })
      g.waMessages[targetJid].sort((a: any, b: any) => (a._ts || 0) - (b._ts || 0))
    }
    g.waLastRawMessages[targetJid] = { key: msgKey, messageTimestamp: nowTs }
  }

  if (chatJid !== remoteJid) {
    linkLidAndPhone(chatJid, remoteJid)
  }
  if (originalTo.includes('@') && originalTo !== remoteJid) {
    linkLidAndPhone(originalTo, remoteJid)
  }

  if (parsed.mediaType && sentMsg?.message && attachmentBase64) {
    ensureDirs()
    const cachedPath = path.join(MEDIA_CACHE_DIR, `${msgKey.id}.dat`)
    const dataUrl = attachmentBase64.startsWith('data:')
      ? attachmentBase64
      : `data:${mimeType || 'application/octet-stream'};base64,${attachmentBase64}`
    try { fs.writeFileSync(cachedPath, dataUrl, 'utf-8') } catch {}
  }

  const idx = g.waChats.findIndex((c: any) => c.id === chatJid)
  const isGrp = chatJid.endsWith('@g.us')
  const name = resolveChatDisplayName(chatJid, isGrp ? 'Grupo' : chatJid.split('@')[0])

  if (idx >= 0) {
    g.waChats[idx] = {
      ...g.waChats[idx],
      name: g.waChats[idx].name || name,
      number: resolveChatPhoneNumber(chatJid, g.waChats[idx].number),
      lastMessage: parsed.text,
      timestamp: formatChatTimestamp(nowTs),
      _ts: nowTs,
    }
  } else {
    g.waChats.unshift({
      id: chatJid,
      name,
      number: resolveChatPhoneNumber(chatJid),
      lastMessage: parsed.text,
      timestamp: formatChatTimestamp(nowTs),
      unreadCount: 0,
      online: false,
      isGroup: isGrp,
      archived: false,
      pinned: false,
      muteEndTime: 0,
      _ts: nowTs,
    })
  }
  sortChatsList(g.waChats)
  scheduleSaveCacheToDisk()

  g.waEmitter.emit('message', { chatId: chatJid, message: parsed })
  g.waEmitter.emit('chats_update')

  return { message: parsed, chatId: chatJid }
}

export async function downloadMedia(msgId: string, _chatId?: string): Promise<string | null> {
  loadCacheFromDiskOnce()
  ensureDirs()
  const safeId = msgId.replace(/[^a-zA-Z0-9_-]/g, '_')
  const cachedPath = path.join(MEDIA_CACHE_DIR, `${safeId}.dat`)
  const legacyPath = path.join(MEDIA_CACHE_DIR, `${msgId}.dat`)
  if (fs.existsSync(cachedPath)) {
    return fs.readFileSync(cachedPath, 'utf-8')
  }
  if (fs.existsSync(legacyPath)) {
    return fs.readFileSync(legacyPath, 'utf-8')
  }
  const rawMsg = g.waRawMessages[msgId]
  if (!rawMsg) return null
  try {
    const buffer = await downloadMediaMessage(rawMsg, 'buffer', {})
    const msg = unwrapMessage(rawMsg.message)
    const mime =
      msg?.imageMessage?.mimetype ||
      msg?.videoMessage?.mimetype ||
      msg?.audioMessage?.mimetype ||
      msg?.documentMessage?.mimetype ||
      msg?.stickerMessage?.mimetype ||
      'application/octet-stream'
    const dataUrl = `data:${mime};base64,${Buffer.from(buffer as Buffer).toString('base64')}`
    try { fs.writeFileSync(cachedPath, dataUrl, 'utf-8') } catch {}
    return dataUrl
  } catch (err) {
    console.error('Erro ao baixar mídia:', err)
    return null
  }
}

export async function restartSocketKeepSession(): Promise<void> {
  if (!hasSavedSessionOnDisk()) return
  g.waManualLogout = false
  if (g.waReconnectTimer) {
    clearTimeout(g.waReconnectTimer)
    g.waReconnectTimer = null
  }
  if (g.waConnectTimeout) {
    clearTimeout(g.waConnectTimeout)
    g.waConnectTimeout = null
  }
  try {
    g.waSocket?.end(undefined)
  } catch {}
  g.waSocket = null
  g.waStatus = 'disconnected'
  g.waQR = null
  g.waOnlineUntil = {}
  g.waReconnectAttempts = 0
  await startConnection()
}

export async function disconnectSocket() {
  g.waManualLogout = true
  if (g.waReconnectTimer) {
    clearTimeout(g.waReconnectTimer)
    g.waReconnectTimer = null
  }
  if (g.waConnectTimeout) {
    clearTimeout(g.waConnectTimeout)
    g.waConnectTimeout = null
  }
  if (g.waCacheSaveTimer) {
    clearTimeout(g.waCacheSaveTimer)
    g.waCacheSaveTimer = null
  }
  try { await g.waSocket?.logout() } catch {}
  try { g.waSocket?.end(undefined) } catch {}
  g.waSocket = null
  g.waStatus = 'disconnected'
  g.waQR = null
  g.waProfile = null
  g.waChats = []
  g.waMessages = {}
  g.waRawMessages = {}
  g.waLastRawMessages = {}
  g.waLidMap = {}
  g.waOnlineUntil = {}
  g.waReconnectAttempts = 0
  if (fs.existsSync(AUTH_DIR)) fs.rmSync(AUTH_DIR, { recursive: true, force: true })
  if (fs.existsSync(CACHE_FILE_PATH)) fs.rmSync(CACHE_FILE_PATH, { force: true })
  g.waEmitter.emit('status', getStatus())
  g.waEmitter.emit('chats_update')
}

function scheduleReconnectWithBackoff() {
  if (g.waManualLogout) return
  if (g.waReconnectTimer) {
    clearTimeout(g.waReconnectTimer)
    g.waReconnectTimer = null
  }
  const delays = [3000, 5000, 10000, 15000]
  const delayMs = delays[Math.min(g.waReconnectAttempts, delays.length - 1)]
  g.waReconnectAttempts += 1
  g.waReconnectTimer = setTimeout(() => {
    g.waReconnectTimer = null
    startConnection().catch(() => {
      scheduleReconnectWithBackoff()
    })
  }, delayMs)
}

export async function startConnection(): Promise<void> {
  loadCacheFromDiskOnce()
  g.waManualLogout = false

  if (g.waStatus === 'connected' && g.waSocket) return

  // Se ficou preso em 'connecting' por mais de 20s sem abrir nem gerar QR, reseta o socket travado
  if (g.waStatus === 'connecting' && g.waSocket) {
    if (Date.now() - (g.waConnectStartedAt || 0) < 20000) {
      return
    }
    try { g.waSocket.end(undefined) } catch {}
    g.waSocket = null
    g.waStatus = 'disconnected'
  }

  if (g.waReconnectTimer) {
    clearTimeout(g.waReconnectTimer)
    g.waReconnectTimer = null
  }
  if (g.waConnectTimeout) {
    clearTimeout(g.waConnectTimeout)
    g.waConnectTimeout = null
  }

  g.waStatus = 'connecting'
  g.waConnectStartedAt = Date.now()
  g.waQR = null
  ensureDirs()
  loadMetaStore()

  // Watchdog de 20s caso a tentativa de conexão trave por oscilação de rede
  g.waConnectTimeout = setTimeout(() => {
    g.waConnectTimeout = null
    if (g.waStatus === 'connecting' && !g.waQR) {
      try { g.waSocket?.end(undefined) } catch {}
      g.waSocket = null
      g.waStatus = 'disconnected'
      scheduleReconnectWithBackoff()
    }
  }, 20000)

  let state: any
  let saveCreds: any
  let version: any
  try {
    const authState = await useMultiFileAuthState(AUTH_DIR)
    state = authState.state
    saveCreds = authState.saveCreds
    const verInfo = await fetchLatestBaileysVersion().catch(() => ({
      version: [2, 3000, 1015901307] as [number, number, number],
    }))
    version = verInfo.version
  } catch {
    g.waSocket = null
    g.waStatus = 'disconnected'
    scheduleReconnectWithBackoff()
    return
  }

  const sock = (typeof makeWASocket === 'function' ? makeWASocket : (makeWASocket as any).default)({
    version,
    logger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    printQRInTerminal: false,
    browser: ['SumiOS', 'Chrome', '115.0'],
    generateHighQualityLinkPreview: true,
    syncFullHistory: true,
    keepAliveIntervalMs: 25000,
    connectTimeoutMs: 30000,
  })
  g.waSocket = sock
  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }: any) => {
    g.waLastEventAt = Date.now()
    if (qr) {
      if (g.waConnectTimeout) {
        clearTimeout(g.waConnectTimeout)
        g.waConnectTimeout = null
      }
      g.waQR = await QRCode.toDataURL(qr, {
        margin: 2,
        width: 320,
        color: { dark: '#0e0e11', light: '#ffffff' },
      })
      g.waStatus = 'connecting'
      g.waEmitter.emit('status', getStatus())
    }
    if (connection === 'close') {
      if (g.waConnectTimeout) {
        clearTimeout(g.waConnectTimeout)
        g.waConnectTimeout = null
      }
      const code = (lastDisconnect?.error as Boom)?.output?.statusCode
      const isLoggedOut = code === DisconnectReason.loggedOut && !g.waManualLogout
      g.waSocket = null
      g.waStatus = 'disconnected'
      g.waQR = null

      if (isLoggedOut) {
        // Desconectado explicitamente pelo celular (401 Logged Out)
        g.waProfile = null
        if (fs.existsSync(AUTH_DIR)) fs.rmSync(AUTH_DIR, { recursive: true, force: true })
        g.waEmitter.emit('status', getStatus())
      } else if (!g.waManualLogout) {
        // Queda de internet, timeout, 515 restart, etc. -> Reconectar eternamente com backoff!
        g.waEmitter.emit('status', getStatus())
        scheduleReconnectWithBackoff()
      }
    }
    if (connection === 'open') {
      if (g.waConnectTimeout) {
        clearTimeout(g.waConnectTimeout)
        g.waConnectTimeout = null
      }
      if (g.waReconnectTimer) {
        clearTimeout(g.waReconnectTimer)
        g.waReconnectTimer = null
      }
      g.waReconnectAttempts = 0
      g.waStatus = 'connected'
      g.waQR = null
      const user = sock.user
      g.waProfile = {
        name: user?.name || 'WhatsApp',
        number: `+${user?.id?.split(':')[0] || ''}`,
        connectedAt: new Date().toLocaleDateString('pt-BR'),
      }
      if (user?.id && (user as any)?.lid) {
        linkLidAndPhone(
          user.id.split(':')[0] + '@s.whatsapp.net',
          (user as any).lid.split(':')[0] + '@lid',
          user.name
        )
      }
      g.waEmitter.emit('status', getStatus())
      g.waEmitter.emit('chats_update')

      setTimeout(() => {
        forceSync().catch(() => {})
      }, 2000)
    }
  })

  const registerContacts = (contacts: any[]) => {
    for (const c of contacts) {
      const id = c.id
      const lid = c.lid || c.lidJid
      const phoneJid = c.phoneNumber || c.pnJid || (id?.endsWith('@s.whatsapp.net') ? id : undefined)
      const resolvedName = c.name || c.notify || c.verifiedName || c.subject

      if (id && resolvedName) {
        g.waContactsMap[id] = resolvedName
      }
      if (lid && resolvedName) {
        g.waContactsMap[lid] = resolvedName
      }
      if (phoneJid && resolvedName) {
        g.waContactsMap[phoneJid] = resolvedName
      }
      if (id && lid) linkLidAndPhone(id, lid, resolvedName)
      if (id && phoneJid) linkLidAndPhone(id, phoneJid, resolvedName)
      if (lid && phoneJid) linkLidAndPhone(lid, phoneJid, resolvedName)
    }
    scheduleSaveCacheToDisk()
  }

  sock.ev.on('contacts.set', ({ contacts }: any) => {
    if (Array.isArray(contacts)) {
      registerContacts(contacts)
      g.waEmitter.emit('chats_update')
    }
  })
  sock.ev.on('contacts.upsert', (contacts: any) => {
    if (Array.isArray(contacts)) {
      registerContacts(contacts)
      g.waEmitter.emit('chats_update')
    }
  })
  sock.ev.on('contacts.update', (contacts: any) => {
    if (Array.isArray(contacts)) {
      registerContacts(contacts)
      g.waEmitter.emit('chats_update')
    }
  })

  sock.ev.on('groups.upsert', (groups: any) => {
    if (!Array.isArray(groups)) return
    for (const group of groups) {
      if (group.id && group.subject) {
        g.waContactsMap[group.id] = group.subject
      }
    }
    scheduleSaveCacheToDisk()
    g.waEmitter.emit('chats_update')
  })
  sock.ev.on('groups.update', (groups: any) => {
    if (!Array.isArray(groups)) return
    for (const group of groups) {
      if (group.id && group.subject) {
        g.waContactsMap[group.id] = group.subject
      }
    }
    scheduleSaveCacheToDisk()
    g.waEmitter.emit('chats_update')
  })

  sock.ev.on('presence.update', ({ id, presences }: any) => {
    if (!id || !presences) return
    const entries = Object.values(presences) as any[]
    const first = entries[0]
    const presence: string = first?.lastKnownPresence || 'unavailable'
    const isGroupEvent = id.endsWith('@g.us')

    const targetIds = [id, g.waLidMap[id]].filter(Boolean)
    for (const tid of targetIds) {
      const chatIdx = g.waChats.findIndex((c: any) => c.id === tid)
      const chat = chatIdx >= 0 ? g.waChats[chatIdx] : null
      const isGroupChat = isGroupEvent || tid.endsWith('@g.us') || Boolean(chat?.isGroup)

      if (isGroupChat) {
        if (chat) chat.online = false
        delete g.waOnlineUntil[tid]
        if (
          presence === 'composing' ||
          presence === 'recording' ||
          presence === 'unavailable' ||
          presence === 'paused'
        ) {
          g.waEmitter.emit('presence', { chatId: tid, presence })
        }
        continue
      }

      if (presence === 'available' || presence === 'composing' || presence === 'recording') {
        g.waOnlineUntil[tid] = Date.now() + 45000
        if (chat) chat.online = true
      } else if (presence === 'unavailable') {
        delete g.waOnlineUntil[tid]
        if (chat) chat.online = false
      }

      g.waEmitter.emit('presence', { chatId: tid, presence })
    }
  })

  const updateMsgStatusInCache = (
    remoteJid: string,
    msgId: string,
    newStatus: 'pending' | 'sent' | 'delivered' | 'read'
  ) => {
    const statusOrder = { pending: 0, sent: 1, delivered: 2, read: 3 }
    const targetJids = [remoteJid, g.waLidMap[remoteJid]].filter(Boolean)
    for (const jid of targetJids) {
      const list = g.waMessages[jid]
      if (!list) continue
      const target = list.find((m: any) => m.id === msgId)
      if (target) {
        const curRank = statusOrder[target.status as keyof typeof statusOrder] ?? 1
        const nextRank = statusOrder[newStatus] ?? 1
        if (nextRank >= curRank) {
          target.status = newStatus
        }
        g.waEmitter.emit('message_status', {
          chatId: jid,
          messageId: msgId,
          status: target.status,
        })
      }
    }
    scheduleSaveCacheToDisk()
  }

  sock.ev.on('messages.update', (updates: any[]) => {
    if (!Array.isArray(updates)) return
    for (const { key, update } of updates) {
      if (!key?.remoteJid || !key?.id || update?.status === undefined) continue
      const mappedStatus = mapWaStatus(update.status, Boolean(key.fromMe ?? true))
      updateMsgStatusInCache(key.remoteJid, key.id, mappedStatus)
    }
  })

  sock.ev.on('message-receipt.update', (receipts: any[]) => {
    if (!Array.isArray(receipts)) return
    for (const { key, receipt } of receipts) {
      if (!key?.remoteJid || !key?.id) continue
      const isRead = Boolean(receipt?.readTimestamp || receipt?.playedTimestamp)
      const isDelivered = Boolean(receipt?.receiptTimestamp)
      if (isRead) {
        updateMsgStatusInCache(key.remoteJid, key.id, 'read')
      } else if (isDelivered) {
        updateMsgStatusInCache(key.remoteJid, key.id, 'delivered')
      }
    }
  })

  const applyChatsUpsertOrUpdate = (incomingChats: any[]) => {
    if (!Array.isArray(incomingChats)) return
    const chatMap: Record<string, any> = {}
    for (const existing of g.waChats) {
      chatMap[existing.id] = existing
    }
    for (const c of incomingChats) {
      if (!isValidChatJid(c.id)) continue
      const isGrp = c.id.endsWith('@g.us')
      if (c.name || c.subject) {
        g.waContactsMap[c.id] = c.name || c.subject
      }
      if (c.lidJid && c.pnJid) {
        linkLidAndPhone(c.lidJid, c.pnJid, c.name || c.subject)
      }
      if (c.lid && c.id) {
        linkLidAndPhone(c.id, c.lid, c.name || c.subject)
      }
      const incTs = toUnixSeconds(c.conversationTimestamp || c.lastMsgTimestamp)
      const prev = chatMap[c.id]
      if (prev) {
        const bestTs = Math.max(toUnixSeconds(prev._ts), incTs)
        chatMap[c.id] = {
          ...prev,
          name: resolveChatDisplayName(c.id, c.name || prev.name),
          number: resolveChatPhoneNumber(c.id, prev.number),
          timestamp: bestTs ? formatChatTimestamp(bestTs) : prev.timestamp,
          unreadCount:
            typeof c.unreadCount === 'number'
              ? c.unreadCount < 0
                ? 1
                : c.unreadCount
              : prev.unreadCount,
          archived: c.archived !== undefined ? Boolean(c.archived) : Boolean(prev.archived),
          pinned: c.pinned !== undefined ? Boolean(c.pinned) : Boolean(prev.pinned),
          muteEndTime:
            c.muteEndTime !== undefined
              ? toUnixSeconds(c.muteEndTime)
              : toUnixSeconds(prev.muteEndTime),
          _ts: bestTs,
        }
      } else {
        chatMap[c.id] = {
          id: c.id,
          name: resolveChatDisplayName(c.id, c.name || (isGrp ? 'Grupo' : c.id.split('@')[0])),
          number: resolveChatPhoneNumber(c.id),
          lastMessage: '',
          timestamp: incTs ? formatChatTimestamp(incTs) : '',
          unreadCount: typeof c.unreadCount === 'number' && c.unreadCount > 0 ? c.unreadCount : 0,
          online: false,
          isGroup: isGrp,
          archived: Boolean(c.archived),
          pinned: Boolean(c.pinned),
          muteEndTime: toUnixSeconds(c.muteEndTime),
          _ts: incTs,
        }
      }
    }
    g.waChats = sortChatsList(
      Object.values(chatMap).filter((c: any) => isValidChatJid(c.id))
    )
    scheduleSaveCacheToDisk()
    g.waEmitter.emit('chats_update')
  }

  sock.ev.on('chats.set', ({ chats }: any) => {
    g.waLastEventAt = Date.now()
    if (Array.isArray(chats)) applyChatsUpsertOrUpdate(chats)
  })
  sock.ev.on('chats.upsert', (chats: any) => {
    g.waLastEventAt = Date.now()
    applyChatsUpsertOrUpdate(chats)
  })
  sock.ev.on('chats.update', (chats: any) => {
    g.waLastEventAt = Date.now()
    applyChatsUpsertOrUpdate(chats)
  })
  sock.ev.on('chats.delete', (deletedIds: string[]) => {
    if (!Array.isArray(deletedIds)) return
    g.waChats = g.waChats.filter((c: any) => !deletedIds.includes(c.id))
    for (const id of deletedIds) {
      delete g.waMessages[id]
    }
    scheduleSaveCacheToDisk()
    g.waEmitter.emit('chats_update')
  })

  sock.ev.on('messaging-history.set', async ({ chats, contacts, messages }: any) => {
    g.waLastEventAt = Date.now()
    if (Array.isArray(contacts)) registerContacts(contacts)

    const chatMap: Record<string, any> = {}
    for (const existing of g.waChats) {
      chatMap[existing.id] = {
        ...existing,
        _ts: toUnixSeconds(existing._ts),
      }
    }

    if (Array.isArray(chats)) {
      for (const c of chats) {
        if (!isValidChatJid(c.id)) continue
        const isGrp = c.id.endsWith('@g.us')
        if (c.name || c.subject) {
          g.waContactsMap[c.id] = c.name || c.subject
        }
        if (c.lidJid && c.pnJid) {
          linkLidAndPhone(c.lidJid, c.pnJid, c.name || c.subject)
        }
        if (c.lid && c.id) {
          linkLidAndPhone(c.id, c.lid, c.name || c.subject)
        }

        const incTs = toUnixSeconds(c.conversationTimestamp || c.lastMsgTimestamp)
        const prev = chatMap[c.id]
        if (prev) {
          const bestTs = Math.max(toUnixSeconds(prev._ts), incTs)
          chatMap[c.id] = {
            ...prev,
            name: resolveChatDisplayName(c.id, c.name || prev.name),
            number: resolveChatPhoneNumber(c.id, prev.number),
            timestamp: bestTs ? formatChatTimestamp(bestTs) : prev.timestamp,
            unreadCount:
              typeof c.unreadCount === 'number'
                ? Math.max(0, c.unreadCount)
                : prev.unreadCount,
            archived: c.archived !== undefined ? Boolean(c.archived) : Boolean(prev.archived),
            pinned: c.pinned !== undefined ? Boolean(c.pinned) : Boolean(prev.pinned),
            muteEndTime:
              c.muteEndTime !== undefined
                ? toUnixSeconds(c.muteEndTime)
                : toUnixSeconds(prev.muteEndTime),
            _ts: bestTs,
          }
        } else {
          chatMap[c.id] = {
            id: c.id,
            name: resolveChatDisplayName(c.id, c.name || (isGrp ? 'Grupo' : c.id.split('@')[0])),
            number: resolveChatPhoneNumber(c.id),
            lastMessage: '',
            timestamp: incTs ? formatChatTimestamp(incTs) : '',
            unreadCount: typeof c.unreadCount === 'number' && c.unreadCount > 0 ? c.unreadCount : 0,
            online: false,
            isGroup: isGrp,
            archived: Boolean(c.archived),
            pinned: Boolean(c.pinned),
            muteEndTime: toUnixSeconds(c.muteEndTime),
            _ts: incTs,
          }
        }
      }
    }

    const touchedChatIds = new Set<string>()
    if (Array.isArray(messages)) {
      for (const msgItem of messages) {
        const { key, message, messageTimestamp, pushName, status: rawStatus } = msgItem
        if (!message || !key?.remoteJid || !isValidChatJid(key.remoteJid)) continue
        const chatId = key.remoteJid
        if (key.remoteJidAlt && isValidChatJid(key.remoteJidAlt)) {
          linkLidAndPhone(chatId, key.remoteJidAlt, pushName)
        }
        if (pushName && !key.fromMe && !chatId.endsWith('@g.us') && !g.waContactsMap[chatId]) {
          g.waContactsMap[chatId] = pushName
          if (g.waLidMap[chatId] && !g.waContactsMap[g.waLidMap[chatId]]) {
            g.waContactsMap[g.waLidMap[chatId]] = pushName
          }
        }

        const msgTs = toUnixSeconds(messageTimestamp)
        const parsed = parseMsg(key, message, msgTs, rawStatus)
        if (!g.waMessages[chatId]) g.waMessages[chatId] = []
        if (!g.waMessages[chatId].find((m: any) => m.id === key.id)) {
          g.waMessages[chatId].push(parsed)
          touchedChatIds.add(chatId)
        }

        storeRawMessage(key.id, { key, message })

        const prevRaw = g.waLastRawMessages[chatId]
        if (!prevRaw || msgTs >= prevRaw.messageTimestamp) {
          g.waLastRawMessages[chatId] = { key, messageTimestamp: msgTs }
        }

        const isGrp = chatId.endsWith('@g.us')
        if (!chatMap[chatId]) {
          chatMap[chatId] = {
            id: chatId,
            name: resolveChatDisplayName(chatId, isGrp ? 'Grupo' : chatId.split('@')[0]),
            number: resolveChatPhoneNumber(chatId),
            lastMessage: parsed.text,
            timestamp: formatChatTimestamp(msgTs),
            unreadCount: 0,
            online: false,
            isGroup: isGrp,
            archived: false,
            pinned: false,
            muteEndTime: 0,
            _ts: msgTs,
          }
        } else if (msgTs >= toUnixSeconds(chatMap[chatId]._ts) || !chatMap[chatId].lastMessage) {
          if (msgTs >= toUnixSeconds(chatMap[chatId]._ts)) {
            chatMap[chatId].lastMessage = parsed.text
            chatMap[chatId].timestamp = formatChatTimestamp(msgTs)
            chatMap[chatId]._ts = msgTs
          } else if (!chatMap[chatId].lastMessage) {
            chatMap[chatId].lastMessage = parsed.text
          }
        }
      }
    }

    for (const cid of Array.from(touchedChatIds)) {
      g.waMessages[cid].sort((a: any, b: any) => (a._ts || 0) - (b._ts || 0))
      const lastMsg = g.waMessages[cid][g.waMessages[cid].length - 1]
      if (lastMsg && chatMap[cid]) {
        const lastMsgTs = toUnixSeconds(lastMsg._ts)
        const chatTs = toUnixSeconds(chatMap[cid]._ts)
        if (lastMsgTs >= chatTs || !chatMap[cid].lastMessage) {
          chatMap[cid].lastMessage = lastMsg.text
          const bestTs = Math.max(chatTs, lastMsgTs)
          chatMap[cid]._ts = bestTs
          chatMap[cid].timestamp = formatChatTimestamp(bestTs)
        }
      }
    }

    g.waChats = sortChatsList(
      Object.values(chatMap).filter((c: any) => isValidChatJid(c.id))
    )
    saveCacheToDisk()
    if (touchedChatIds.size > 0) {
      g.waEmitter.emit('history_sync', { chatIds: Array.from(touchedChatIds) })
    }
    g.waEmitter.emit('chats_update')

    setTimeout(() => {
      void runBackgroundSync()
    }, 1500)
  })

  sock.ev.on('messages.upsert', ({ messages: msgs, type }: any) => {
    g.waLastEventAt = Date.now()
    if (type !== 'notify' && type !== 'append') return
    for (const msg of msgs) {
      if (!msg.message || !msg.key?.remoteJid || !isValidChatJid(msg.key.remoteJid)) continue
      const chatId = msg.key.remoteJid
      if (msg.key?.remoteJidAlt && isValidChatJid(msg.key.remoteJidAlt)) {
        linkLidAndPhone(chatId, msg.key.remoteJidAlt, msg.pushName)
      }
      if (msg.pushName && !msg.key.fromMe && !chatId.endsWith('@g.us') && !g.waContactsMap[chatId]) {
        g.waContactsMap[chatId] = msg.pushName
        if (g.waLidMap[chatId] && !g.waContactsMap[g.waLidMap[chatId]]) {
          g.waContactsMap[g.waLidMap[chatId]] = msg.pushName
        }
      }

      const msgTs =
        toUnixSeconds(msg.messageTimestamp) ||
        (type === 'notify' ? Math.floor(Date.now() / 1000) : 0)
      const parsed = parseMsg(msg.key, msg.message, msgTs, msg.status)
      if (!g.waMessages[chatId]) g.waMessages[chatId] = []
      if (!g.waMessages[chatId].find((m: any) => m.id === msg.key.id)) {
        g.waMessages[chatId].push(parsed)
        g.waMessages[chatId].sort((a: any, b: any) => (a._ts || 0) - (b._ts || 0))
      }

      storeRawMessage(msg.key.id, msg)

      const prevRaw = g.waLastRawMessages[chatId]
      if (!prevRaw || parsed._ts >= prevRaw.messageTimestamp) {
        g.waLastRawMessages[chatId] = { key: msg.key, messageTimestamp: parsed._ts }
      }

      const idx = g.waChats.findIndex((c: any) => c.id === chatId)
      const isGrp = chatId.endsWith('@g.us')
      const name = resolveChatDisplayName(chatId, isGrp ? 'Grupo' : chatId.split('@')[0])
      if (idx >= 0) {
        const prevTs = toUnixSeconds(g.waChats[idx]._ts)
        const isNewer = parsed._ts >= prevTs
        const bestTs = Math.max(prevTs, parsed._ts)
        g.waChats[idx] = {
          ...g.waChats[idx],
          name,
          number: resolveChatPhoneNumber(chatId, g.waChats[idx].number),
          lastMessage: isNewer ? parsed.text : g.waChats[idx].lastMessage || parsed.text,
          timestamp: formatChatTimestamp(bestTs),
          unreadCount:
            type === 'notify'
              ? msg.key.fromMe
                ? 0
                : (g.waChats[idx].unreadCount || 0) + 1
              : g.waChats[idx].unreadCount || 0,
          _ts: bestTs,
        }
      } else {
        g.waChats.unshift({
          id: chatId,
          name,
          number: resolveChatPhoneNumber(chatId),
          lastMessage: parsed.text,
          timestamp: formatChatTimestamp(parsed._ts),
          unreadCount: type === 'notify' && !msg.key.fromMe ? 1 : 0,
          online: false,
          isGroup: isGrp,
          archived: false,
          pinned: false,
          muteEndTime: 0,
          _ts: parsed._ts,
        })
      }
      sortChatsList(g.waChats)
      scheduleSaveCacheToDisk()

      g.waEmitter.emit('message', { chatId, message: parsed })
      g.waEmitter.emit('chats_update')

      if (isGrp && !g.waContactsMap[chatId]) {
        sock.groupMetadata(chatId).then((meta: any) => {
          if (meta?.subject) {
            g.waContactsMap[chatId] = meta.subject
            scheduleSaveCacheToDisk()
            g.waEmitter.emit('chats_update')
          }
        }).catch(() => {})
      }
    }
  })
}
