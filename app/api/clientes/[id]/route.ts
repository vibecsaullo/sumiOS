import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import {
  bulkClientActionInDb,
  createOrUpdateClientInDb,
  getClient360InDb,
} from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const auth = await requireModuleOrgContext("clients");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const data = await getClient360InDb(auth.ctx.userId, context.params.id);
    if (!data.client) {
      return NextResponse.json({ error: "Cliente não encontrado" }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const auth = await requireModuleOrgContext("clients");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const body = await req.json();
    const res = await createOrUpdateClientInDb(auth.ctx.userId, { ...body, id: context.params.id });
    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: res.error, duplicateConflict: res.duplicateConflict },
        { status: res.status }
      );
    }
    return NextResponse.json({ success: true, client: res.client });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const auth = await requireModuleOrgContext("clients");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    await bulkClientActionInDb(auth.ctx.userId, {
      clientIds: [context.params.id],
      action: "softDelete",
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
