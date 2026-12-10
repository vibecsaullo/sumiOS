import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requireOrgContext, type OrgRole } from "@/lib/supabase/org";
import {
  ALL_ORG_ROLES,
  INVITABLE_ROLES,
  canManageTeam,
  canonicalizePhoneE164,
  normalizeOrgRole,
  resolveAllowedModules,
} from "@/lib/auth/rbac";
import { sendInviteEmail } from "@/lib/email/send-invite-email";
import { sendInviteWhatsApp } from "@/lib/whatsapp/send-invite-whatsapp";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOrgContext(ALL_ORG_ROLES);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const membersWithModules = await ctx.admin
    .from("organization_members")
    .select("id, user_id, role, status, allowed_modules, joined_at, created_at")
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: true });

  let rawMembers: any[] = membersWithModules.data || [];
  if (
    membersWithModules.error?.message?.includes("allowed_modules") ||
    membersWithModules.error?.message?.includes("status")
  ) {
    const legacyMembers = await ctx.admin
      .from("organization_members")
      .select("id, user_id, role, created_at")
      .eq("organization_id", ctx.organizationId)
      .order("created_at", { ascending: true });
    rawMembers = legacyMembers.data || [];
  }

  const userIds = rawMembers.map((m) => m.user_id).filter(Boolean);
  let profileMap = new Map<string, any>();
  if (userIds.length > 0) {
    const profWithPhone = await ctx.admin
      .from("profiles")
      .select("id, email, full_name, phone_canonical, avatar_url")
      .in("id", userIds);
    const profRows = profWithPhone.error?.message?.includes("phone_canonical")
      ? (
          await ctx.admin
            .from("profiles")
            .select("id, email, full_name, avatar_url")
            .in("id", userIds)
        ).data || []
      : profWithPhone.data || [];
    profileMap = new Map(profRows.map((p: any) => [p.id, p]));
  }

  const invitesRes = await ctx.admin
    .from("organization_invites")
    .select("id, email, role, status, token, expires_at, created_at")
    .eq("organization_id", ctx.organizationId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  return NextResponse.json({
    organizationId: ctx.organizationId,
    currentUserRole: normalizeOrgRole(ctx.role),
    members: rawMembers.map((m) => {
      const role = normalizeOrgRole(m.role);
      return {
        ...m,
        role,
        status: m.status || "active",
        allowed_modules: resolveAllowedModules(role, m.allowed_modules),
        profile: profileMap.get(m.user_id) || undefined,
      };
    }),
    invites: (invitesRes.data || []).map((inv: any) => ({
      ...inv,
      role: normalizeOrgRole(inv.role),
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canManageTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão para convidar membros" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const reqOrigin = new URL(request.url).origin;

  // Reenviar convite existente
  if (body.action === "resend" && body.inviteId) {
    const { data: existingInv } = await ctx.admin
      .from("organization_invites")
      .select("*")
      .eq("id", String(body.inviteId))
      .eq("organization_id", ctx.organizationId)
      .eq("status", "pending")
      .maybeSingle();

    if (!existingInv) {
      return NextResponse.json({ error: "Convite pendente não encontrado" }, { status: 404 });
    }

    const [orgRes, profRes] = await Promise.all([
      ctx.admin.from("organizations").select("name").eq("id", ctx.organizationId).maybeSingle(),
      ctx.admin.from("profiles").select("full_name, email").eq("id", ctx.userId).maybeSingle(),
    ]);

    const inviteUrl = `${reqOrigin}/convite/${existingInv.token}`;
    const isWppOnly = String(existingInv.email || "").endsWith("@whatsapp.local");
    const orgName = orgRes.data?.name || "Workspace";
    const inviterName = profRes.data?.full_name || profRes.data?.email || "Um administrador";

    const wppPhone =
      existingInv.phone_canonical ||
      (isWppOnly ? String(existingInv.email).replace(/^wpp-/, "").replace(/@whatsapp\.local$/, "") : "");

    const [emailRes, whatsappRes] = await Promise.all([
      isWppOnly
        ? Promise.resolve({ sent: false })
        : sendInviteEmail({
            toEmail: existingInv.email,
            organizationName: orgName,
            inviterName,
            invitedByUserId: ctx.userId,
            role: existingInv.role,
            inviteUrl,
          }),
      wppPhone
        ? sendInviteWhatsApp({
            organizationId: ctx.organizationId,
            toPhone: wppPhone,
            organizationName: orgName,
            inviterName,
            role: existingInv.role,
            inviteUrl,
          })
        : Promise.resolve({ sent: false }),
    ]);

    return NextResponse.json({
      ok: true,
      invite: existingInv,
      inviteUrl,
      emailSent: emailRes.sent,
      whatsappSent: whatsappRes.sent,
    });
  }

  const emailInput = String(body.email || "").trim().toLowerCase();
  const phoneCanonical = canonicalizePhoneE164(body.phone || "");
  const channel: "email" | "whatsapp" | "both" =
    body.channel === "whatsapp" || body.channel === "both" ? body.channel : "email";
  const role = normalizeOrgRole(body.role || "sales");
  const resolvedModules = resolveAllowedModules(role, body.allowedModules);

  if (!INVITABLE_ROLES.includes(role as any)) {
    return NextResponse.json({ error: "Papel inválido para convite" }, { status: 400 });
  }

  if ((!emailInput || !emailInput.includes("@")) && !phoneCanonical) {
    return NextResponse.json(
      { error: "Informe um e-mail ou WhatsApp válido" },
      { status: 400 }
    );
  }

  // Se o administrador optou por adicionar diretamente uma conta existente encontrada
  if (body.directAddUserId) {
    const targetUserId = String(body.directAddUserId);
    const memberPayload: Record<string, any> = {
      organization_id: ctx.organizationId,
      user_id: targetUserId,
      role,
      status: "active",
      allowed_modules: resolvedModules,
      invited_by: ctx.userId,
      joined_at: new Date().toISOString(),
    };
    const { error: addErr } = await ctx.admin
      .from("organization_members")
      .upsert(memberPayload, { onConflict: "organization_id,user_id" });

    if (addErr?.message?.includes("allowed_modules")) {
      const { allowed_modules: _am, ...legacy } = memberPayload;
      await ctx.admin
        .from("organization_members")
        .upsert(legacy, { onConflict: "organization_id,user_id" });
    } else if (addErr) {
      return NextResponse.json({ error: addErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, directAdded: true });
  }

  const inviteEmail =
    emailInput && emailInput.includes("@")
      ? emailInput
      : `wpp-${phoneCanonical}@whatsapp.local`;

  const token = randomBytes(24).toString("hex");
  const insertPayload: Record<string, any> = {
    organization_id: ctx.organizationId,
    email: inviteEmail,
    role,
    allowed_modules: resolvedModules,
    token,
    status: "pending",
    invited_by: ctx.userId,
  };

  let { data: invite, error } = await ctx.admin
    .from("organization_invites")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error?.message?.includes("allowed_modules")) {
    const { allowed_modules: _am, ...legacyInsert } = insertPayload;
    const retry = await ctx.admin
      .from("organization_invites")
      .insert(legacyInsert)
      .select("*")
      .single();
    invite = retry.data;
    error = retry.error;
  }

  if (error || !invite) {
    return NextResponse.json({ error: error?.message || "Erro ao criar convite" }, { status: 500 });
  }

  const [orgRes, profRes] = await Promise.all([
    ctx.admin.from("organizations").select("name").eq("id", ctx.organizationId).maybeSingle(),
    ctx.admin.from("profiles").select("full_name, email").eq("id", ctx.userId).maybeSingle(),
  ]);

  const orgName = orgRes.data?.name || "Workspace";
  const inviterName = profRes.data?.full_name || profRes.data?.email || "Um administrador";
  const inviteUrl = `${reqOrigin}/convite/${invite.token}`;

  const [emailRes, whatsappRes] = await Promise.all([
    (channel === "email" || channel === "both") && !inviteEmail.endsWith("@whatsapp.local")
      ? sendInviteEmail({
          toEmail: inviteEmail,
          organizationName: orgName,
          inviterName,
          invitedByUserId: ctx.userId,
          role,
          inviteUrl,
        })
      : Promise.resolve({ sent: false }),
    (channel === "whatsapp" || channel === "both") && phoneCanonical
      ? sendInviteWhatsApp({
          organizationId: ctx.organizationId,
          toPhone: phoneCanonical,
          organizationName: orgName,
          inviterName,
          role,
          inviteUrl,
        })
      : Promise.resolve({ sent: false }),
  ]);

  return NextResponse.json({
    ok: true,
    invite,
    inviteUrl,
    emailSent: emailRes.sent,
    whatsappSent: whatsappRes.sent,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canManageTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão para gerenciar equipe" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const memberId = String(body.memberId || "").trim();
  const nextRole = normalizeOrgRole(String(body.role || "").trim()) as OrgRole;
  const nextStatus = body.status as "active" | "suspended" | undefined;

  if (!memberId || !ALL_ORG_ROLES.includes(nextRole)) {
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

  const updatePayload: Record<string, any> = {
    role: nextRole,
    updated_at: new Date().toISOString(),
  };
  if (nextStatus === "active" || nextStatus === "suspended") {
    updatePayload.status = nextStatus;
  }
  if (body.allowedModules && typeof body.allowedModules === "object") {
    updatePayload.allowed_modules = resolveAllowedModules(nextRole, body.allowedModules);
  } else if (body.role && !body.allowedModules) {
    updatePayload.allowed_modules = resolveAllowedModules(nextRole, null);
  }

  const { error } = await ctx.admin
    .from("organization_members")
    .update(updatePayload)
    .eq("id", memberId)
    .eq("organization_id", ctx.organizationId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canManageTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão para gerenciar equipe" }, { status: 403 });
  }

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
