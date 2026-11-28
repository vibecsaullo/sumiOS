import { NextResponse } from 'next/server'
import { getContacts } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(getContacts())
}
