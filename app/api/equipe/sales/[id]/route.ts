import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canAccessTeam } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!canAccessTeam(auth.ctx.role, auth.ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const auditStatus =
    body.auditStatus === "verified" ||
    body.auditStatus === "pending_review" ||
    body.auditStatus === "disputed"
      ? body.auditStatus
      : null;

  if (!auditStatus) {
    return NextResponse.json({ error: "auditStatus inválido" }, { status: 400 });
  }

  const { error } = await auth.ctx.admin
    .from("sales_ledger")
    .update({
      audit_status: auditStatus,
      reviewed_by: auth.ctx.userId,
      review_note: body.reviewNote ? String(body.reviewNote).trim() : null,
    })
    .eq("id", params.id)
    .eq("organization_id", auth.ctx.organizationId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
