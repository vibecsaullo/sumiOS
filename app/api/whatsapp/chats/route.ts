import { NextResponse } from 'next/server'
import { fetchChatsFromEvolution, getMetaLists } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const chats = await fetchChatsFromEvolution(false)
    return NextResponse.json({
      chats,
      customLists: getMetaLists(),
    })
  } catch (err: any) {
    return NextResponse.json({ chats: [], customLists: getMetaLists(), error: err?.message })
  }
}
