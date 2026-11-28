import { NextResponse } from 'next/server'
import { performChatAction, getChats, getMetaLists } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const { chatId, action, payload } = await request.json()
    await performChatAction(chatId, action, payload)
    return NextResponse.json({
      success: true,
      chats: getChats(),
      customLists: getMetaLists(),
    })
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Erro ao executar ação na conversa' },
      { status: 500 }
    )
  }
}
