import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireOrgContext, type OrgRole } from "@/lib/supabase/org";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOrgContext(["owner", "admin", "member", "viewer"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const [membersRes, invitesRes] = await Promise.all([
    ctx.admin
      .from("organization_members")
      .select("id, user_id, role, created_at, profile:profiles!organization_members_user_id_fkey(email, full_name, avatar_url)")
      .eq("organization_id", ctx.organizationId)
      .order("created_at", { ascending: true }),
    ctx.admin
      .from("organization_invites")
      .select("id, email, role, status, token, expires_at, created_at")
      .eq("organization_id", ctx.organizationId)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);

  return NextResponse.json({
    organizationId: ctx.organizationId,
    currentUserRole: ctx.role,
    members: membersRes.data || [],
    invites: invitesRes.data || [],
  });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext(["owner", "admin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  const role = (body.role || "member") as OrgRole;

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "E-mail inválido" }, { status: 400 });
  }
  if (!["admin", "member", "viewer"].includes(role)) {
    return NextResponse.json({ error: "Papel inválido para convite" }, { status: 400 });
  }

  const token = randomBytes(24).toString("hex");
  const { data: invite, error } = await ctx.admin
    .from("organization_invites")
    .insert({
      organization_id: ctx.organizationId,
      email,
      role,
      token,
      status: "pending",
      invited_by: ctx.userId,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, invite });
}

export async function PATCH(request: Request) {
  const auth = await requireOrgContext(["owner", "admin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));
  const memberId = String(body.memberId || "").trim();
  const nextRole = String(body.role || "").trim() as OrgRole;

  if (!memberId || !["owner", "admin", "member", "viewer"].includes(nextRole)) {
    return NextResponse.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  if (nextRole === "owner" && ctx.role !== "owner") {
    return NextResponse.json(
      { error: "Apenas proprietários (owner) podem promover outro owner" },
      { status: 403 }
    );
  }

  const { data: target } = await ctx.admin
    .from("organization_members")
    .select("id, role, user_id")
    .eq("id", memberId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();

  if (!target) {
    return NextResponse.json({ error: "Membro não encontrado nesta organização" }, { status: 404 });
  }

  if (target.role === "owner" && ctx.role !== "owner") {
    return NextResponse.json(
      { error: "Apenas um owner pode alterar o papel de outro owner" },
      { status: 403 }
    );
  }

  const { error } = await ctx.admin
    .from("organization_members")
    .update({ role: nextRole, updated_at: new Date().toISOString() })
    .eq("id", memberId)
    .eq("organization_id", ctx.organizationId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireOrgContext(["owner", "admin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const memberId = searchParams.get("memberId");
  const inviteId = searchParams.get("inviteId");

  if (inviteId) {
    const { error } = await ctx.admin
      .from("organization_invites")
      .update({ status: "revoked", updated_at: new Date().toISOString() })
      .eq("id", inviteId)
      .eq("organization_id", ctx.organizationId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (memberId) {
    const { data: target } = await ctx.admin
      .from("organization_members")
      .select("id, user_id, role")
      .eq("id", memberId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    if (!target) {
      return NextResponse.json({ error: "Membro não encontrado" }, { status: 404 });
    }
    if (target.user_id === ctx.userId) {
      return NextResponse.json({ error: "Você não pode remover a si mesmo" }, { status: 400 });
    }
    if (target.role === "owner" && ctx.role !== "owner") {
      return NextResponse.json({ error: "Apenas owner pode remover outro owner" }, { status: 403 });
    }

    const { error } = await ctx.admin
      .from("organization_members")
      .delete()
      .eq("id", memberId)
      .eq("organization_id", ctx.organizationId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Informe memberId ou inviteId" }, { status: 400 });
}
