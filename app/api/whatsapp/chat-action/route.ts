import { NextResponse } from 'next/server'
import {
  performChatAction,
  getChats,
  getMetaLists,
  getLabels,
  getCurrentInstanceName,
  runWithCurrentUserWhatsApp,
} from '@/lib/whatsapp/evolution-client'
import { bulkChatActionInDb } from '@/lib/whatsapp/repository'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { chatId, chatIds, action, payload } = await request.json()
      const targets: string[] = Array.isArray(chatIds)
        ? chatIds.filter(Boolean)
        : chatId
        ? [String(chatId)]
        : []

      for (const tid of targets) {
        await performChatAction(tid, action, payload)
      }
      if (targets.length > 0) {
        await bulkChatActionInDb(getCurrentInstanceName(), {
          chatJids: targets,
          action,
          payload,
        })
      }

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
