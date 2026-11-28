import { NextResponse } from 'next/server'
import { fetchMessagesFromEvolution, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { searchParams } = new URL(request.url)
      const chatId = searchParams.get('chatId') || ''
      if (!chatId) return NextResponse.json([])
      const msgs = await fetchMessagesFromEvolution(chatId, 60, 1)
      return NextResponse.json(msgs)
    } catch {
      return NextResponse.json([])
    }
  })
}
