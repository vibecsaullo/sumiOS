import { NextResponse } from 'next/server'
import { getStatusAsync, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  return runWithCurrentUserWhatsApp(async () => {
    const st = await getStatusAsync()
    return NextResponse.json(st)
  })
}
