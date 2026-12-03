import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import { sanitizeClientsInDb } from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const body = await req.json().catch(() => ({}));
    const legacyClients = Array.isArray(body?.legacyClients) ? body.legacyClients : [];
    const summary = await sanitizeClientsInDb(userId, legacyClients);
    return NextResponse.json({ success: true, ...summary });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
