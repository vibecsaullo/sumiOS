import { NextRequest, NextResponse } from "next/server";
import { recordEmailTrackingEventInDb } from "@/lib/email/repository";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export async function GET(req: NextRequest) {
  try {
    const loggedUserId = await getAuthenticatedUserId().catch(() => null);
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    // Ignorar acessos originados pelo próprio usuário logado no CRM (evita falsos positivos)
    if (token && !loggedUserId) {
      await recordEmailTrackingEventInDb({
        token,
        eventType: "open",
        userAgent: req.headers.get("user-agent") || undefined,
      });
    }
  } catch {}

  return new NextResponse(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    },
  });
}
