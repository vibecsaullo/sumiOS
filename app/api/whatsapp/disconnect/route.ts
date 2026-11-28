import { NextResponse } from 'next/server'
import { disconnectSocket } from '@/lib/whatsapp/evolution-client'

export async function POST() {
  await disconnectSocket()
  return NextResponse.json({ success: true })
}
