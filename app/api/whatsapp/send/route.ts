import { NextResponse } from 'next/server'
import {
  sendMessage,
  getCurrentInstanceName,
  runWithCurrentUserWhatsApp,
} from '@/lib/whatsapp/evolution-client'
import { saveInternalNoteInDb } from '@/lib/whatsapp/repository'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const {
        to,
        text,
        attachmentBase64,
        attachmentName,
        mimeType,
        quotedMessageId,
        clientTempId,
        messageKind,
        isInternalNote,
      } = await request.json()

      // Trava rígida no backend: notas internas NUNCA são enviadas à Evolution API
      if (messageKind === 'internal_note' || isInternalNote === true) {
        const noteText = String(text || '').trim()
        if (!to || !noteText) {
          return NextResponse.json(
            { success: false, error: 'Nota interna vazia ou destinatário ausente.' },
            { status: 400 }
          )
        }
        const saved = await saveInternalNoteInDb(getCurrentInstanceName(), {
          chatJid: String(to),
          text: noteText,
        })
        return NextResponse.json({
          success: true,
          internalNote: true,
          message: saved,
        })
      }

      const result = await sendMessage(
        to,
        text || '',
        attachmentBase64,
        attachmentName,
        mimeType,
        quotedMessageId,
        clientTempId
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
