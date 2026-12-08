import { NextResponse } from "next/server";
import { ORG_COOKIE_NAME, requireOrgContext } from "@/lib/supabase/org";
import { createSupabaseAdminClient, getAuthenticatedUserId } from "@/lib/supabase/admin";

import { ALL_ORG_ROLES, normalizeOrgRole } from "@/lib/auth/rbac";
import { createWorkspaceAtomic } from "@/lib/workspaces/genesis";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOrgContext(ALL_ORG_ROLES);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  const includeKv = new URL(request.url).searchParams.get("includeKv") === "1";

  const [membershipsRes, kvRes] = await Promise.all([
    ctx.admin
      .from("organization_members")
      .select("role, status, organization:organizations(id, name, slug, plan, monthly_goal, created_at)")
      .eq("user_id", ctx.userId)
      .neq("status", "suspended")
      .order("created_at", { ascending: true }),
    includeKv
      ? ctx.admin
          .from("workspace_kv")
          .select("storage_key, data")
          .eq("user_id", ctx.userId)
          .eq("organization_id", ctx.organizationId)
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (membershipsRes.error) {
    return NextResponse.json({ error: membershipsRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    activeOrganizationId: ctx.organizationId,
    activeRole: normalizeOrgRole(ctx.role),
    allowedModules: ctx.allowedModules,
    organizations: (membershipsRes.data || []).map((m: any) => ({
      ...m.organization,
      role: normalizeOrgRole(m.role),
    })),
    ...(includeKv && Array.isArray(kvRes.data) ? { kvRows: kvRes.data } : {}),
  });
}

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Service role indisponível" }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));

  // Trocar organização ativa (valida vínculo antes de setar cookie)
  if (body.action === "switch" && body.organizationId) {
    const { data: member } = await admin
      .from("organization_members")
      .select("organization_id, role, status")
      .eq("organization_id", String(body.organizationId))
      .eq("user_id", userId)
      .maybeSingle();

    if (!member || member.status === "suspended") {
      return NextResponse.json({ error: "Acesso negado a esta organização" }, { status: 403 });
    }

    const res = NextResponse.json({
      ok: true,
      activeOrganizationId: member.organization_id,
      role: member.role,
    });
    res.cookies.set(ORG_COOKIE_NAME, member.organization_id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  }

  // Criar nova organização (Atomic Genesis)
  const name = String(body.name || "").trim();
  const created = await createWorkspaceAtomic(admin, userId, name);
  if (!created.ok) {
    return NextResponse.json({ error: created.error }, { status: 400 });
  }

  const res = NextResponse.json({ ok: true, organization: created.organization });
  res.cookies.set(ORG_COOKIE_NAME, created.organization.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
