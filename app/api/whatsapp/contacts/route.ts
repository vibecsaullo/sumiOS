import { NextResponse } from 'next/server'
import { getContacts } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(getContacts())
}
