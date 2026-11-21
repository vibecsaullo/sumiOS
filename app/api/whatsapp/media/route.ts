import { NextResponse } from 'next/server'
import { downloadMedia } from '@/lib/whatsapp/baileys-client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id') || searchParams.get('messageId') || ''
    if (!id) {
      return new Response('Missing id', { status: 400 })
    }
    const dataUrl = await downloadMedia(id)
    if (!dataUrl) {
      return new Response('Media not found', { status: 404 })
    }

    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) {
      return new Response('Invalid media format', { status: 500 })
    }

    const mime = match[1] || 'application/octet-stream'
    const base64Data = match[2]
    const buffer = Buffer.from(base64Data, 'base64')

    return new Response(buffer, {
      headers: {
        'Content-Type': mime,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch (err: any) {
    return new Response(err?.message || 'Error streaming media', { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const { messageId, chatId } = await request.json()
    const base64 = await downloadMedia(messageId, chatId)
    if (!base64) return NextResponse.json({ error: 'Mídia não encontrada' }, { status: 404 })
    return NextResponse.json({ base64 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao baixar mídia' }, { status: 500 })
  }
}
