import { NextResponse } from "next/server";
import {
  getCurrentInstanceName,
  runWithCurrentUserWhatsApp,
} from "@/lib/whatsapp/evolution-client";
import { searchConversationsAndMessagesInDb } from "@/lib/whatsapp/repository";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { searchParams } = new URL(request.url);
      const q = searchParams.get("q") || "";
      if (!q.trim()) {
        return NextResponse.json({ success: true, chatJids: [], snippets: {} });
      }
      const data = await searchConversationsAndMessagesInDb(
        getCurrentInstanceName(),
        q
      );
      return NextResponse.json({ success: true, ...data });
    } catch (err: any) {
      return NextResponse.json(
        { success: false, chatJids: [], snippets: {}, error: err?.message },
        { status: 500 }
      );
    }
  });
}
