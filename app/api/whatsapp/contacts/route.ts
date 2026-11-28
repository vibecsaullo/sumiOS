import { NextResponse } from 'next/server'
import { getContacts, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return runWithCurrentUserWhatsApp(async () => {
    return NextResponse.json(getContacts())
  })
}
