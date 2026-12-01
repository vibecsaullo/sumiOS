import { NextResponse } from "next/server";
import {
  fetchBusinessProfileForChat,
  runWithCurrentUserWhatsApp,
} from "@/lib/whatsapp/evolution-client";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runWithCurrentUserWhatsApp(async () => {
    try {
      const { searchParams } = new URL(request.url);
      const chatId = searchParams.get("chatId") || "";
      if (!chatId) {
        return NextResponse.json({ isBusiness: false, isVerified: false });
      }
      const info = await fetchBusinessProfileForChat(chatId);
      return NextResponse.json(info);
    } catch {
      return NextResponse.json({ isBusiness: false, isVerified: false });
    }
  });
}
