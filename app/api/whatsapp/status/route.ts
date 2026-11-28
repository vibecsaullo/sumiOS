import { NextResponse } from 'next/server'
import { getStatusAsync } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  const st = await getStatusAsync()
  return NextResponse.json(st)
}
