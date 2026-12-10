import { NextRequest, NextResponse } from "next/server";
import { recordEmailTrackingEventInDb } from "@/lib/email/repository";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");
  const target = searchParams.get("url") || "/";

  try {
    const loggedUserId = await getAuthenticatedUserId().catch(() => null);
    if (token && !loggedUserId) {
      await recordEmailTrackingEventInDb({
        token,
        eventType: "click",
        targetUrl: target,
        userAgent: req.headers.get("user-agent") || undefined,
      });
    }
  } catch {}

  const safeUrl = target.startsWith("http://") || target.startsWith("https://") ? target : "/";
  return NextResponse.redirect(safeUrl, { status: 302 });
}
