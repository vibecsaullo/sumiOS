import { NextResponse } from "next/server";
import { handleEvolutionWebhook } from "@/lib/whatsapp/evolution-client";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const expectedSecret = process.env.EVOLUTION_WEBHOOK_SECRET;
    if (expectedSecret) {
      const { searchParams } = new URL(request.url);
      const provided =
        request.headers.get("x-webhook-secret") ||
        request.headers.get("apikey") ||
        searchParams.get("token") ||
        "";
      if (provided !== expectedSecret) {
        return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
      }
    }

    const body = await request.json();

    // Processamento assíncrono em segundo plano para responder 200 OK imediato à Evolution API
    void handleEvolutionWebhook(body).catch((err) => {
      console.error("[WhatsApp Webhook async error]:", err);
    });

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Webhook error" }, { status: 500 });
  }
}
