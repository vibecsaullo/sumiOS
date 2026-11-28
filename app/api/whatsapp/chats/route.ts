import { NextResponse } from 'next/server'
import { fetchChatsFromEvolution, getMetaLists, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const chats = await fetchChatsFromEvolution(false)
      return NextResponse.json({
        chats,
        customLists: getMetaLists(),
      })
    } catch (err: any) {
      return NextResponse.json({ chats: [], customLists: getMetaLists(), error: err?.message })
    }
  })
}
