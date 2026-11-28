import { NextResponse } from 'next/server'
import { startConnection, getStatus } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    await startConnection()
    return NextResponse.json(getStatus())
  } catch (err: any) {
    return NextResponse.json(
      { status: 'disconnected', qr: null, error: err?.message || 'Erro ao conectar Evolution API' },
      { status: 500 }
    )
  }
}
