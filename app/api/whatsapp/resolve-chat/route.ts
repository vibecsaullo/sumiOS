import { NextResponse } from 'next/server'
import { resolveExistingChatId } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const { query } = await request.json()
    if (!query) {
      return NextResponse.json({ error: 'Query obrigatória' }, { status: 400 })
    }
    const result = await resolveExistingChatId(String(query))
    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao resolver contato' },
      { status: 500 }
    )
  }
}
