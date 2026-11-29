import { NextResponse } from 'next/server'
import { fetchChatsFromEvolution, getMetaLists, getLabels, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const chats = await fetchChatsFromEvolution(false)
      return NextResponse.json({
        chats,
        customLists: getMetaLists(),
        labels: getLabels(),
      })
    } catch (err: any) {
      return NextResponse.json({ chats: [], customLists: getMetaLists(), labels: getLabels(), error: err?.message })
    }
  })
}
