import { NextResponse } from 'next/server'
import { disconnectSocket, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export async function POST() {
  return runWithCurrentUserWhatsApp(async () => {
    await disconnectSocket()
    return NextResponse.json({ success: true })
  })
}
