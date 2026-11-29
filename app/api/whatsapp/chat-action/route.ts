import { NextResponse } from 'next/server'
import { performChatAction, getChats, getMetaLists, getLabels, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { chatId, action, payload } = await request.json()
      await performChatAction(chatId, action, payload)
      return NextResponse.json({
        success: true,
        chats: getChats(),
        customLists: getMetaLists(),
        labels: getLabels(),
      })
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Erro ao executar ação na conversa' },
        { status: 500 }
      )
    }
  })
}
