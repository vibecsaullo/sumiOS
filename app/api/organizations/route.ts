import { NextResponse } from "next/server";
import { ORG_COOKIE_NAME, requireOrgContext } from "@/lib/supabase/org";
import { createSupabaseAdminClient, getAuthenticatedUserId } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOrgContext(["owner", "admin", "member", "viewer"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const { data: memberships, error } = await ctx.admin
    .from("organization_members")
    .select("role, organization:organizations(id, name, slug, plan, monthly_goal, created_at)")
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    activeOrganizationId: ctx.organizationId,
    activeRole: ctx.role,
    organizations: (memberships || []).map((m: any) => ({
      ...m.organization,
      role: m.role,
    })),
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
      .select("organization_id, role")
      .eq("organization_id", String(body.organizationId))
      .eq("user_id", userId)
      .maybeSingle();

    if (!member) {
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

  // Criar nova organização
  const name = String(body.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "Nome da organização é obrigatório" }, { status: 400 });
  }

  const slug =
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") +
    "-" +
    Date.now().toString(36);

  const { data: org, error: orgErr } = await admin
    .from("organizations")
    .insert({ name, slug, created_by: userId })
    .select("*")
    .single();

  if (orgErr || !org) {
    return NextResponse.json({ error: orgErr?.message || "Erro ao criar organização" }, { status: 500 });
  }

  await admin.from("organization_members").insert({
    organization_id: org.id,
    user_id: userId,
    role: "owner",
    invited_by: userId,
  });

  const res = NextResponse.json({ ok: true, organization: { ...org, role: "owner" } });
  res.cookies.set(ORG_COOKIE_NAME, org.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
