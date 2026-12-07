import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "./server";

export function createSupabaseAdminClient() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    "https://jjaaovrwecrrnjntwqfg.supabase.co";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getAuthenticatedUserId(): Promise<string | null> {
  try {
    const supabase = createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user?.id || null;
  } catch {
    return null;
  }
}

export async function getOrCreateWhatsAppInstanceName(
  userId: string | null,
  explicitOrgId?: string | null
): Promise<string> {
  const defaultInst = (process.env.EVOLUTION_INSTANCE || "sumios").trim();
  if (!userId) return defaultInst;

  let orgId = explicitOrgId || null;
  if (!orgId) {
    try {
      const { cookies } = await import("next/headers");
      orgId = cookies().get("sumios_org_id")?.value || null;
    } catch {}
  }

  const admin = createSupabaseAdminClient();
  if (admin && !orgId) {
    try {
      const { data: mem } = await admin
        .from("organization_members")
        .select("organization_id")
        .eq("user_id", userId)
        .neq("status", "suspended")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      orgId = mem?.organization_id || null;
    } catch {}
  }

  const baseId = (orgId || userId).replace(/-/g, "").slice(0, 12);
  const instanceName = `sumios_${baseId}`;
  if (!admin || !orgId) return instanceName;

  try {
    const { data: orgConn, error: orgConnErr } = await admin
      .from("whatsapp_connections")
      .select("instance_name")
      .eq("organization_id", orgId)
      .maybeSingle();

    if (!orgConnErr) {
      if (orgConn?.instance_name) {
        return orgConn.instance_name;
      }
      await admin.from("whatsapp_connections").insert({
        organization_id: orgId,
        user_id: userId,
        instance_name: instanceName,
        status: "disconnected",
        updated_at: new Date().toISOString(),
      });
      return instanceName;
    }
  } catch {}

  return instanceName;
}
