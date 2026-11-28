import { NextResponse } from 'next/server'
import { performMessageAction, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { chatId, messageId, action, payload } = await request.json()
      if (!chatId || !messageId || !action) {
        return NextResponse.json({ error: 'Parâmetros obrigatórios ausentes' }, { status: 400 })
      }
      const result = await performMessageAction(chatId, messageId, action, payload)
      return NextResponse.json(result)
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Erro ao executar ação na mensagem' },
        { status: 500 }
      )
    }
  })
}
