import { NextResponse } from 'next/server'
import { startConnection, getStatus } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function POST() {
  await startConnection()
  return NextResponse.json(getStatus())
}
