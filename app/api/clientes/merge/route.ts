import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import { mergeClientsInDb } from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { primaryId, secondaryIds, resolvedFields } = await req.json();
    if (!primaryId || !Array.isArray(secondaryIds) || secondaryIds.length === 0) {
      return NextResponse.json({ error: "primaryId e secondaryIds são obrigatórios" }, { status: 400 });
    }
    const res = await mergeClientsInDb(userId, { primaryId, secondaryIds, resolvedFields });
    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
