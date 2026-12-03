import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { canManageTeam, canonicalizePhoneE164 } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canManageTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão para gerenciar equipe" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const emailRaw = String(body.email || "").trim().toLowerCase();
  const phoneRaw = String(body.phone || "").trim();
  const phoneCanonical = canonicalizePhoneE164(phoneRaw);

  if (!emailRaw && !phoneCanonical) {
    return NextResponse.json({ found: false });
  }

  let matchedProfile: any = null;

  if (emailRaw && emailRaw.includes("@")) {
    const { data } = await ctx.admin
      .from("profiles")
      .select("id, full_name, email, phone_canonical, avatar_url")
      .eq("email", emailRaw)
      .maybeSingle();
    if (data) matchedProfile = data;
  }

  if (!matchedProfile && phoneCanonical) {
    const { data } = await ctx.admin
      .from("profiles")
      .select("id, full_name, email, phone_canonical, avatar_url")
      .eq("phone_canonical", phoneCanonical)
      .maybeSingle();
    if (data) matchedProfile = data;
  }

  if (!matchedProfile) {
    return NextResponse.json({ found: false });
  }

  const { data: existingMember } = await ctx.admin
    .from("organization_members")
    .select("id, role, status")
    .eq("organization_id", ctx.organizationId)
    .eq("user_id", matchedProfile.id)
    .maybeSingle();

  return NextResponse.json({
    found: true,
    alreadyMember: Boolean(existingMember),
    memberStatus: existingMember?.status || null,
    user: {
      id: matchedProfile.id,
      fullName: matchedProfile.full_name || matchedProfile.email?.split("@")[0] || "Usuário",
      email: matchedProfile.email || null,
      phoneCanonical: matchedProfile.phone_canonical || null,
      avatarUrl: matchedProfile.avatar_url || null,
    },
  });
}
