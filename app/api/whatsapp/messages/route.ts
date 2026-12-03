import { NextResponse } from 'next/server'
import {
  fetchMessagesFromEvolution,
  getCurrentInstanceName,
  runWithCurrentUserWhatsApp,
} from '@/lib/whatsapp/evolution-client'
import { listMessagesByCursorFromDb } from '@/lib/whatsapp/repository'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { searchParams } = new URL(request.url)
      const chatId = searchParams.get('chatId') || ''
      if (!chatId) return NextResponse.json([])

      const beforeTsRaw = searchParams.get('beforeTs')
      const limit = Number(searchParams.get('limit') || 40)
      if (beforeTsRaw) {
        const beforeTs = Number(beforeTsRaw)
        const page = await listMessagesByCursorFromDb(getCurrentInstanceName(), {
          chatJid: chatId,
          beforeTs: Number.isFinite(beforeTs) ? beforeTs : undefined,
          limit: Number.isFinite(limit) ? limit : 40,
        })
        return NextResponse.json(page)
      }

      const msgs = await fetchMessagesFromEvolution(chatId, 60, 1)
      return NextResponse.json(msgs)
    } catch {
      return NextResponse.json([])
    }
  })
}
