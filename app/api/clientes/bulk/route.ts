import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessClients } from "@/lib/auth/rbac";
import { bulkClientActionInDb } from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (!canAccessClients(auth.ctx.role, auth.ctx.allowedModules)) {
      return NextResponse.json({ error: "Sem permissão para acessar Clientes" }, { status: 403 });
    }
    const { clientIds, action, payload } = await req.json();
    if (!Array.isArray(clientIds) || clientIds.length === 0 || !action) {
      return NextResponse.json({ error: "clientIds e action são obrigatórios" }, { status: 400 });
    }
    if (action === "hardDelete" && auth.ctx.role !== "owner" && auth.ctx.role !== "admin") {
      return NextResponse.json(
        { error: "Apenas owner ou admin podem excluir clientes definitivamente" },
        { status: 403 }
      );
    }
    const res = await bulkClientActionInDb(auth.ctx.userId, { clientIds, action, payload });
    return NextResponse.json({ success: true, ...res });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
