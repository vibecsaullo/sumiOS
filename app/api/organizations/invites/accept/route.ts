import { NextResponse } from "next/server";
import { createSupabaseAdminClient, getAuthenticatedUserId } from "@/lib/supabase/admin";
import { ORG_COOKIE_NAME } from "@/lib/supabase/org";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Faça login para aceitar o convite" }, { status: 401 });
  }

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

  const { data: prof } = await admin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();

  if (prof?.email && prof.email.toLowerCase() !== invite.email.toLowerCase()) {
    return NextResponse.json(
      { error: "Este convite foi enviado para outro endereço de e-mail" },
      { status: 403 }
    );
  }

  await admin.from("organization_members").upsert(
    {
      organization_id: invite.organization_id,
      user_id: userId,
      role: invite.role,
      invited_by: invite.invited_by,
    },
    { onConflict: "organization_id,user_id" }
  );

  await admin
    .from("organization_invites")
    .update({
      status: "accepted",
      accepted_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invite.id);

  const res = NextResponse.json({ ok: true, organizationId: invite.organization_id });
  res.cookies.set(ORG_COOKIE_NAME, invite.organization_id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
