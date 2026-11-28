import { NextResponse } from 'next/server'
import { sendMessage, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { to, text, attachmentBase64, attachmentName, mimeType, quotedMessageId } = await request.json()
      const result = await sendMessage(
        to,
        text || '',
        attachmentBase64,
        attachmentName,
        mimeType,
        quotedMessageId
      )
      return NextResponse.json({ success: true, ...result })
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Erro ao enviar mensagem' },
        { status: 500 }
      )
    }
  })
}
