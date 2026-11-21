import { NextResponse } from 'next/server'
import { getChats, getMetaLists } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({
    chats: getChats(),
    customLists: getMetaLists(),
  })
}
