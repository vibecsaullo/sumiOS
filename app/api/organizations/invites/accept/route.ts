import { NextResponse } from "next/server";
import { createSupabaseAdminClient, getAuthenticatedUserId } from "@/lib/supabase/admin";
import { ORG_COOKIE_NAME } from "@/lib/supabase/org";
import {
  canonicalizePhoneE164,
  normalizeOrgRole,
  resolveAllowedModules,
  ROLE_LABELS,
} from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = String(searchParams.get("token") || "").trim();
  if (!token) {
    return NextResponse.json({ valid: false, error: "Token inválido" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ valid: false, error: "Service role indisponível" }, { status: 500 });
  }

  const { data: invite, error } = await admin
    .from("organization_invites")
    .select("id, email, role, status, expires_at, organization_id, invited_by")
    .eq("token", token)
    .maybeSingle();

  if (error || !invite) {
    return NextResponse.json({ valid: false, error: "Convite não encontrado" }, { status: 404 });
  }

  if (invite.status !== "pending") {
    return NextResponse.json(
      { valid: false, error: "Este convite já foi utilizado ou cancelado" },
      { status: 410 }
    );
  }

  if (new Date(invite.expires_at).getTime() < Date.now()) {
    await admin
      .from("organization_invites")
      .update({ status: "expired" })
      .eq("id", invite.id);
    return NextResponse.json({ valid: false, error: "Este convite expirou" }, { status: 410 });
  }

  const [orgRes, inviterRes] = await Promise.all([
    admin.from("organizations").select("name").eq("id", invite.organization_id).maybeSingle(),
    invite.invited_by
      ? admin.from("profiles").select("full_name, email").eq("id", invite.invited_by).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const normalizedRole = normalizeOrgRole(invite.role);
  return NextResponse.json({
    valid: true,
    email: invite.email,
    role: normalizedRole,
    roleLabel: ROLE_LABELS[normalizedRole],
    organizationName: orgRes.data?.name || "Workspace",
    inviterName: inviterRes.data?.full_name || inviterRes.data?.email || "Equipe",
  });
}

export async function POST(request: Request) {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Service role indisponível" }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const token = String(body.token || "").trim();
  if (!token) {
    return NextResponse.json({ error: "Token de convite inválido" }, { status: 400 });
  }

  const { data: invite, error } = await admin
    .from("organization_invites")
    .select("*")
    .eq("token", token)
    .eq("status", "pending")
    .maybeSingle();

  if (error || !invite) {
    return NextResponse.json({ error: "Convite não encontrado ou já utilizado" }, { status: 404 });
  }

  if (new Date(invite.expires_at).getTime() < Date.now()) {
    await admin
      .from("organization_invites")
      .update({ status: "expired" })
      .eq("id", invite.id);
    return NextResponse.json({ error: "Convite expirado" }, { status: 410 });
  }

  let userId = await getAuthenticatedUserId();

  const isWhatsAppOnlyInvite = String(invite.email || "").endsWith("@whatsapp.local");

  // Fluxo de cadastro direto no aceite do convite (se ainda não tiver conta)
  if (!userId && body.password) {
    const password = String(body.password || "");
    const fullName = String(body.fullName || "").trim() || invite.email.split("@")[0];
    const signupEmail = String(body.email || invite.email || "").trim().toLowerCase();
    const phoneCanonical = canonicalizePhoneE164(body.phone || "");

    if (!signupEmail || !signupEmail.includes("@") || signupEmail.endsWith("@whatsapp.local")) {
      return NextResponse.json(
        { error: "Informe um e-mail válido para criar sua conta" },
        { status: 400 }
      );
    }
    if (!isWhatsAppOnlyInvite && signupEmail !== String(invite.email || "").trim().toLowerCase()) {
      return NextResponse.json(
        { error: "Este convite foi enviado para outro endereço de e-mail" },
        { status: 403 }
      );
    }
    if (!phoneCanonical) {
      return NextResponse.json(
        { error: "Informe um número de WhatsApp válido com DDD" },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "A senha deve ter pelo menos 6 caracteres" },
        { status: 400 }
      );
    }

    const { data: createdUser, error: createErr } = await admin.auth.admin.createUser({
      email: signupEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone_canonical: phoneCanonical,
      },
    });

    if (createErr || !createdUser?.user?.id) {
      return NextResponse.json(
        { error: createErr?.message || "Não foi possível criar sua conta. Tente fazer login." },
        { status: 400 }
      );
    }

    userId = createdUser.user.id;
    await admin.from("profiles").upsert({
      id: userId,
      email: signupEmail,
      full_name: fullName,
      phone_canonical: phoneCanonical,
      default_organization_id: invite.organization_id,
      onboarding_done: true,
      updated_at: new Date().toISOString(),
    });
  }

  if (!userId) {
    return NextResponse.json(
      { error: "Faça login ou crie sua senha para aceitar o convite" },
      { status: 401 }
    );
  }

  const { data: prof } = await admin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();

  if (!isWhatsAppOnlyInvite && prof?.email && prof.email.toLowerCase() !== invite.email.toLowerCase()) {
    return NextResponse.json(
      { error: "Este convite foi enviado para outro endereço de e-mail" },
      { status: 403 }
    );
  }

  const normalizedRole = normalizeOrgRole(invite.role);
  const resolvedModules = resolveAllowedModules(normalizedRole, invite.allowed_modules);

  const memberPayload: Record<string, any> = {
    organization_id: invite.organization_id,
    user_id: userId,
    role: normalizedRole,
    status: "active",
    allowed_modules: resolvedModules,
    invited_by: invite.invited_by,
    joined_at: new Date().toISOString(),
  };

  const { error: memUpsertErr } = await admin
    .from("organization_members")
    .upsert(memberPayload, { onConflict: "organization_id,user_id" });

  if (memUpsertErr?.message?.includes("allowed_modules")) {
    const { allowed_modules: _am, ...legacyPayload } = memberPayload;
    await admin
      .from("organization_members")
      .upsert(legacyPayload, { onConflict: "organization_id,user_id" });
  }

  await admin
    .from("organization_invites")
    .update({
      status: "accepted",
      accepted_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invite.id);

  const res = NextResponse.json({
    ok: true,
    organizationId: invite.organization_id,
    email: invite.email,
  });
  res.cookies.set(ORG_COOKIE_NAME, invite.organization_id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
