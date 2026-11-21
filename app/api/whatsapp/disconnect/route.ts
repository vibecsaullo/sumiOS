import { NextResponse } from 'next/server'
import { disconnectSocket } from '@/lib/whatsapp/baileys-client'

export async function POST() {
  await disconnectSocket()
  return NextResponse.json({ success: true })
}
