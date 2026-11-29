import { NextResponse } from 'next/server'
import { forceSync, getChats, getMetaLists, getLabels, runWithCurrentUserWhatsApp } from '@/lib/whatsapp/evolution-client'

export const dynamic = 'force-dynamic'

export async function POST() {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const syncInfo = await forceSync()
      return NextResponse.json({
        ...syncInfo,
        chats: getChats(),
        customLists: getMetaLists(),
        labels: getLabels(),
      })
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Erro ao sincronizar' },
        { status: 500 }
      )
    }
  })
}
