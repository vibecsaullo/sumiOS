import type { SupabaseClient } from "@supabase/supabase-js";

export interface DefaultFunnelStageSpec {
  slug: string;
  title: string;
  subtitle: string;
  color: string;
  order_index: number;
  is_closed: boolean;
}

export const DEFAULT_FUNNEL_STAGES: DefaultFunnelStageSpec[] = [
  {
    slug: "a-prospectar",
    title: "A prospectar",
    subtitle: "Leads novos e não contatados",
    color: "#94a3b8",
    order_index: 0,
    is_closed: false,
  },
  {
    slug: "conversando",
    title: "Conversando",
    subtitle: "Primeiro contato realizado",
    color: "#3b82f6",
    order_index: 1,
    is_closed: false,
  },
  {
    slug: "demo",
    title: "Demo",
    subtitle: "Apresentação ou diagnóstico",
    color: "#8b5cf6",
    order_index: 2,
    is_closed: false,
  },
  {
    slug: "proposta-enviada",
    title: "Proposta enviada",
    subtitle: "Aguardando retorno da proposta",
    color: "#f59e0b",
    order_index: 3,
    is_closed: false,
  },
  {
    slug: "reuniao",
    title: "Reunião",
    subtitle: "Negociação e alinhamento final",
    color: "#ec4899",
    order_index: 4,
    is_closed: false,
  },
  {
    slug: "fechou",
    title: "Fechou",
    subtitle: "Negócio ganho no período",
    color: "#16a34a",
    order_index: 5,
    is_closed: true,
  },
  {
    slug: "nutricao",
    title: "Nutrição",
    subtitle: "Acompanhamento de médio prazo",
    color: "#06b6d4",
    order_index: 6,
    is_closed: false,
  },
];

export async function seedDefaultFunnelStages(
  admin: SupabaseClient,
  organizationId: string
): Promise<void> {
  try {
    const rows = DEFAULT_FUNNEL_STAGES.map((st) => ({
      organization_id: organizationId,
      slug: st.slug,
      title: st.title,
      subtitle: st.subtitle,
      color: st.color,
      order_index: st.order_index,
      is_closed: st.is_closed,
      updated_at: new Date().toISOString(),
    }));
    await admin
      .from("funnel_stages")
      .upsert(rows, { onConflict: "organization_id,slug" });
  } catch {}
}

export async function clearOperationalDataForWorkspace(
  admin: SupabaseClient,
  organizationId: string
): Promise<void> {
  const tables = [
    "workspace_kv",
    "crm_activities",
    "deal_stage_history",
    "crm_deals",
    "leads",
    "monthly_goals",
    "monthly_report_snapshots",
    "calendar_events",
    "project_tasks",
    "project_milestones",
    "project_billing_items",
    "project_notes",
    "project_links",
    "project_attachments",
    "projects",
    "clients",
    "whatsapp_messages",
    "whatsapp_chats",
    "whatsapp_contacts",
    "email_messages",
    "email_threads",
    "email_accounts",
  ];

  for (const table of tables) {
    try {
      await admin.from(table).delete().eq("organization_id", organizationId);
    } catch {}
  }
}

export async function createWorkspaceAtomic(
  admin: SupabaseClient,
  userId: string,
  rawName: string
): Promise<{ ok: true; organization: any } | { ok: false; error: string }> {
  const name = rawName.trim();
  if (!name) {
    return { ok: false, error: "Nome do workspace é obrigatório" };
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
    .insert({ name, slug, created_by: userId, monthly_goal: 0 })
    .select("*")
    .single();

  if (orgErr || !org) {
    return { ok: false, error: orgErr?.message || "Erro ao criar workspace" };
  }

  const { error: memErr } = await admin.from("organization_members").insert({
    organization_id: org.id,
    user_id: userId,
    role: "owner",
    status: "active",
    invited_by: userId,
    joined_at: new Date().toISOString(),
  });

  if (memErr) {
    // Fallback sem colunas novas caso migration 013 ainda não tenha sido aplicada
    await admin.from("organization_members").insert({
      organization_id: org.id,
      user_id: userId,
      role: "owner",
      invited_by: userId,
    });
  }

  await seedDefaultFunnelStages(admin, org.id);

  return { ok: true, organization: { ...org, role: "owner" } };
}
