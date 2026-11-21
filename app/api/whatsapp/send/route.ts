import { NextResponse } from 'next/server'
import { sendMessage } from '@/lib/whatsapp/baileys-client'

export async function POST(request: Request) {
  try {
    const {
      to,
      text,
      attachmentBase64,
      attachmentName,
      mimeType,
      quotedMessageId,
    } = await request.json()
    const result = await sendMessage(
      to,
      text || '',
      attachmentBase64,
      attachmentName,
      mimeType,
      quotedMessageId
    )
    return NextResponse.json({
      success: true,
      message: result.message,
      chatId: result.chatId,
    })
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Erro ao enviar' },
      { status: 500 }
    )
  }
}
