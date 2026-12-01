import { getEmitter, getStatus, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    const emitter = getEmitter()
    const encoder = new TextEncoder()

  let closed = false
  let heartbeat: ReturnType<typeof setInterval> | null = null
  let chatsUpdateTimer: ReturnType<typeof setTimeout> | null = null
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null

  const sendEvent = (type: string, payload: any) => {
    if (closed || !streamController) return
    try {
      const chunk = `data: ${JSON.stringify({ type, payload })}\n\n`
      streamController.enqueue(encoder.encode(chunk))
    } catch {
      cleanup()
    }
  }

  const onMessage = (payload: any) => sendEvent('message', payload)
  const onChatsUpdate = () => {
    if (closed || chatsUpdateTimer) return
    chatsUpdateTimer = setTimeout(() => {
      chatsUpdateTimer = null
      sendEvent('chats_update', { ts: Date.now() })
    }, 350)
  }
  const onHistorySync = (payload: any) => sendEvent('history_sync', payload)
  const onMessageStatus = (payload: any) => sendEvent('message_status', payload)
  const onMessageDeleted = (payload: any) => sendEvent('message_deleted', payload)
  const onPresence = (payload: any) => sendEvent('presence', payload)
  const onStatus = (payload: any) => sendEvent('status', payload)

  const cleanup = () => {
    if (closed) return
    closed = true
    if (heartbeat) {
      clearInterval(heartbeat)
      heartbeat = null
    }
    if (chatsUpdateTimer) {
      clearTimeout(chatsUpdateTimer)
      chatsUpdateTimer = null
    }
    emitter.off('message', onMessage)
    emitter.off('chats_update', onChatsUpdate)
    emitter.off('history_sync', onHistorySync)
    emitter.off('message_status', onMessageStatus)
    emitter.off('message_deleted', onMessageDeleted)
    emitter.off('presence', onPresence)
    emitter.off('status', onStatus)
    try {
      streamController?.close()
    } catch {}
    streamController = null
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller

      // Enviar status inicial assim que conectar
      sendEvent('status', getStatus())

      emitter.on('message', onMessage)
      emitter.on('chats_update', onChatsUpdate)
      emitter.on('history_sync', onHistorySync)
      emitter.on('message_status', onMessageStatus)
      emitter.on('message_deleted', onMessageDeleted)
      emitter.on('presence', onPresence)
      emitter.on('status', onStatus)

      // Heartbeat a cada 15s para manter a conexão SSE viva e sinalizar atividade ao cliente
      heartbeat = setInterval(() => {
        if (closed || !streamController) return
        try {
          sendEvent('ping', { ts: Date.now() })
        } catch {
          cleanup()
        }
      }, 15000)

      request.signal.addEventListener('abort', cleanup)
    },
    cancel() {
      cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
  })
}
