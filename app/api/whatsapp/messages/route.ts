import { NextResponse } from 'next/server'
import { getMessages } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const chatId = searchParams.get('chatId') || ''
  return NextResponse.json(getMessages(chatId))
}
