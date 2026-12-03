import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import { bulkClientActionInDb } from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { clientIds, action, payload } = await req.json();
    if (!Array.isArray(clientIds) || clientIds.length === 0 || !action) {
      return NextResponse.json({ error: "clientIds e action são obrigatórios" }, { status: 400 });
    }
    const res = await bulkClientActionInDb(userId, { clientIds, action, payload });
    return NextResponse.json({ success: true, ...res });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
