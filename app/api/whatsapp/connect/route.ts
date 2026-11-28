import { NextResponse } from 'next/server'
import { startConnection, getStatus, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST() {
  return runWithCurrentUserWhatsApp(async () => {
    await startConnection()
    return NextResponse.json(getStatus())
  })
}
