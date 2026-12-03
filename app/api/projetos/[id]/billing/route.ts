import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/supabase/admin";
import {
  createBillingItemInDb,
  updateBillingItemInDb,
} from "@/lib/projects/deliverables-and-finance";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const body = await req.json();
    const res = await createBillingItemInDb(userId, id, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userId = (await getAuthenticatedUserId()) || "anon";
    const { id } = await context.params;
    const body = await req.json();
    if (!body?.itemId) {
      return NextResponse.json({ ok: false, error: "itemId é obrigatório." }, { status: 400 });
    }
    const res = await updateBillingItemInDb(userId, id, body.itemId, body);
    return NextResponse.json(res, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
