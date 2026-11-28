import { NextResponse } from 'next/server'
import { resolveExistingChatId, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { query, name } = await request.json()
      if (!query) return NextResponse.json({ error: 'Query obrigatória' }, { status: 400 })
      const result = await resolveExistingChatId(String(query), name ? String(name) : undefined)
      return NextResponse.json(result)
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || 'Erro ao resolver contato' },
        { status: 500 }
      )
    }
  })
}
