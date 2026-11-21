import { NextResponse } from 'next/server'
import { fetchOlderMessages, getMessages, getEmitter } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const { chatId, count } = await request.json()
    if (!chatId) {
      return NextResponse.json({ error: 'chatId obrigatório' }, { status: 400 })
    }

    const emitter = getEmitter()
    const beforeCount = getMessages(chatId).length

    const requested = await fetchOlderMessages(chatId, Number(count) || 50)
    if (requested) {
      // Aguardar até 2.2s ou até o evento history_sync chegar do WhatsApp
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          emitter.off('history_sync', onHistory)
          resolve()
        }, 2200)

        const onHistory = () => {
          clearTimeout(timer)
          emitter.off('history_sync', onHistory)
          resolve()
        }
        emitter.on('history_sync', onHistory)
      })
    }

    const messages = getMessages(chatId)
    return NextResponse.json({
      success: true,
      added: Math.max(0, messages.length - beforeCount),
      messages,
    })
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Erro ao buscar histórico antigo' },
      { status: 500 }
    )
  }
}
