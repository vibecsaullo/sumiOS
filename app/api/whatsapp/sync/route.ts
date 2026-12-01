import { NextResponse } from 'next/server'
import { forceSync, getChats, getMessages, getMetaLists, getLabels, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      let activeChatId: string | null = null
      try {
        const body = await request.json()
        if (body && typeof body.activeChatId === 'string' && body.activeChatId.trim()) {
          activeChatId = body.activeChatId.trim()
        }
      } catch {
        // Body opcional
      }

      const syncInfo = await forceSync(activeChatId)
      return NextResponse.json({
        ...syncInfo,
        chats: getChats(),
        customLists: getMetaLists(),
        labels: getLabels(),
        ...(activeChatId ? { activeMessages: getMessages(activeChatId) } : {}),
      })
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Erro ao sincronizar com a Evolution API' },
        { status: 500 }
      )
    }
  })
}
