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
  userId: string | null
): Promise<string> {
  const defaultInst = (process.env.EVOLUTION_INSTANCE || "sumios").trim();
  if (!userId) return defaultInst;

  const admin = createSupabaseAdminClient();
  const instanceName = `sumios_${userId.replace(/-/g, "").slice(0, 12)}`;
  if (!admin) return instanceName;

  try {
    const { data } = await admin
      .from("whatsapp_connections")
      .select("instance_name")
      .eq("user_id", userId)
      .maybeSingle();

    if (data?.instance_name) {
      return data.instance_name;
    }

    await admin.from("whatsapp_connections").upsert(
      {
        user_id: userId,
        instance_name: instanceName,
        status: "disconnected",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
  } catch {}

  return instanceName;
}
