import { NextResponse } from 'next/server'
import { downloadMedia, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id') || searchParams.get('messageId') || ''
    if (!id) return new Response('Missing id', { status: 400 })

    const dataUrl = await downloadMedia(id)
    if (!dataUrl) return new Response('Media not found', { status: 404 })

    // Aceita mimetypes com parâmetros como "audio/ogg; codecs=opus"
    const match = dataUrl.match(/^data:(.+?);base64,(.+)$/)
    if (!match) return new Response('Invalid media format', { status: 500 })

    const mime = match[1] || 'application/octet-stream'
    const buffer = Buffer.from(match[2], 'base64')
    const total = buffer.length

    const rangeHeader = request.headers.get('range')
    if (rangeHeader) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-')
      const start = parseInt(parts[0], 10) || 0
      const end = parts[1] ? Math.min(parseInt(parts[1], 10), total - 1) : total - 1
      const chunk = buffer.subarray(start, end + 1)

      return new Response(chunk, {
        status: 206,
        headers: {
          'Content-Type': mime,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunk.length),
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      })
    }

    return new Response(buffer, {
      headers: {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch (err: any) {
    return new Response(err?.message || 'Error streaming media', { status: 500 })
  }
  })
}

export async function POST(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
  try {
    const { messageId, chatId } = await request.json()
    const base64 = await downloadMedia(messageId, chatId)
    if (!base64) return NextResponse.json({ error: 'Mídia não encontrada' }, { status: 404 })
    return NextResponse.json({ base64 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao baixar mídia' }, { status: 500 })
  }
  })
}
