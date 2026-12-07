import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessClients } from "@/lib/auth/rbac";
import { sanitizeClientsInDb } from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!canAccessClients(auth.ctx.role, auth.ctx.allowedModules)) {
      return NextResponse.json({ success: false, error: "Sem permissão para acessar Clientes" }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const legacyClients = Array.isArray(body?.legacyClients) ? body.legacyClients : [];
    const summary = await sanitizeClientsInDb(auth.ctx.userId, legacyClients);
    return NextResponse.json({ success: true, ...summary });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
