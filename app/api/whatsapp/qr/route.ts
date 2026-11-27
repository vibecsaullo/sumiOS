import { NextResponse } from 'next/server'
import { startConnection, getStatus } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  await startConnection()

  // Aguarda brevemente até 2.5s caso o primeiro QR ainda esteja sendo gerado
  const deadline = Date.now() + 2500
  let current = getStatus()
  while (
    current.status !== 'connected' &&
    !current.qr &&
    !current.hasCachedChats &&
    Date.now() < deadline
  ) {
    await new Promise((r) => setTimeout(r, 150))
    current = getStatus()
  }

  return NextResponse.json(current)
}
