import { NextResponse } from 'next/server'
import { fetchOlderMessages, getMessages, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { chatId, count } = await request.json()
      if (!chatId) {
        return NextResponse.json({ error: 'chatId obrigatório' }, { status: 400 })
      }
      const before = getMessages(chatId).length
      await fetchOlderMessages(chatId, Number(count) || 50)
      const messages = getMessages(chatId)
      return NextResponse.json({
        success: true,
        added: Math.max(0, messages.length - before),
        messages,
      })
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Erro ao buscar histórico antigo' },
        { status: 500 }
      )
    }
  })
}
