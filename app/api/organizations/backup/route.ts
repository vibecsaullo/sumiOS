import { NextResponse } from "next/server";
import { ORG_COOKIE_NAME, requireOrgContext } from "@/lib/supabase/org";
import { canManageTeam } from "@/lib/auth/rbac";
import {
  clearOperationalDataForWorkspace,
  seedDefaultFunnelStages,
} from "@/lib/workspaces/genesis";

export const dynamic = "force-dynamic";

function toCsv(rows: any[]): string {
  if (!rows || rows.length === 0) return "";
  const headers = Array.from(
    rows.reduce((set, r) => {
      Object.keys(r || {}).forEach((k) => set.add(k));
      return set;
    }, new Set<string>())
  ) as string[];
  const escape = (val: any) => {
    const str =
      val === null || val === undefined
        ? ""
        : typeof val === "object"
        ? JSON.stringify(val)
        : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  return [
    headers.join(","),
    ...rows.map((r) => headers.map((h) => escape(r?.[h])).join(",")),
  ].join("\n");
}

export async function GET(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canManageTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão para acessar backups" }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const backupId = searchParams.get("id");
  const csvEntity = searchParams.get("csv");

  if (csvEntity) {
    const allowedTables: Record<string, string> = {
      clients: "clients",
      leads: "leads",
      deals: "crm_deals",
      projects: "projects",
    };
    const table = allowedTables[csvEntity];
    if (!table) {
      return NextResponse.json({ error: "Entidade CSV inválida" }, { status: 400 });
    }
    const { data, error } = await ctx.admin
      .from(table)
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const csv = toCsv(data || []);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sumios-${csvEntity}-${ctx.organizationId.slice(0, 8)}.csv"`,
      },
    });
  }

  if (backupId) {
    const { data: row, error } = await ctx.admin
      .from("workspace_backups")
      .select("*")
      .eq("id", backupId)
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    if (error || !row) {
      return NextResponse.json({ error: "Backup não encontrado" }, { status: 404 });
    }

    return new NextResponse(JSON.stringify(row.snapshot_json, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="backup-${ctx.organizationId.slice(0, 8)}-${row.id.slice(0, 8)}.json"`,
      },
    });
  }

  const { data: backups, error } = await ctx.admin
    .from("workspace_backups")
    .select("id, label, size_bytes, record_counts, created_at")
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .limit(15);

  if (error) {
    return NextResponse.json({
      backups: [],
      schemaPending: error.message.includes("workspace_backups"),
    });
  }

  return NextResponse.json({ backups: backups || [], schemaPending: false });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  if (!canManageTeam(ctx.role, ctx.allowedModules)) {
    return NextResponse.json({ error: "Sem permissão para gerenciar backups" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "create");

  const { data: org } = await ctx.admin
    .from("organizations")
    .select("*")
    .eq("id", ctx.organizationId)
    .maybeSingle();

  if (!org) {
    return NextResponse.json({ error: "Workspace não encontrado" }, { status: 404 });
  }

  if (action === "reset") {
    if (String(body.confirmName || "").trim() !== org.name) {
      return NextResponse.json(
        { error: "Digite o nome exato do workspace para confirmar o reset." },
        { status: 400 }
      );
    }
    await clearOperationalDataForWorkspace(ctx.admin, ctx.organizationId);
    await seedDefaultFunnelStages(ctx.admin, ctx.organizationId);
    return NextResponse.json({ ok: true });
  }

  if (action === "delete_workspace") {
    if (ctx.role !== "owner") {
      return NextResponse.json(
        { error: "Apenas o proprietário (owner) pode excluir o workspace." },
        { status: 403 }
      );
    }
    if (String(body.confirmName || "").trim() !== org.name) {
      return NextResponse.json(
        { error: "Digite o nome exato do workspace para confirmar a exclusão." },
        { status: 400 }
      );
    }

    const { data: memberships } = await ctx.admin
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", ctx.userId)
      .neq("organization_id", ctx.organizationId);

    const remaining = memberships || [];
    if (remaining.length === 0) {
      return NextResponse.json(
        { error: "Não é possível excluir o único workspace ativo da conta." },
        { status: 400 }
      );
    }

    await clearOperationalDataForWorkspace(ctx.admin, ctx.organizationId);
    const { error: delErr } = await ctx.admin
      .from("organizations")
      .delete()
      .eq("id", ctx.organizationId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    const nextOrgId = remaining[0].organization_id;
    const res = NextResponse.json({ ok: true, nextOrganizationId: nextOrgId });
    res.cookies.set(ORG_COOKIE_NAME, nextOrgId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  }

  // Gerar snapshot JSON completo isolado exclusivamente por ctx.organizationId
  const [
    stagesRes,
    clientsRes,
    leadsRes,
    dealsRes,
    goalsRes,
    projectsRes,
    tasksRes,
    billingRes,
    eventsRes,
  ] = await Promise.all([
    ctx.admin.from("funnel_stages").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("clients").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("leads").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("crm_deals").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("monthly_goals").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("projects").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("project_tasks").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("project_billing_items").select("*").eq("organization_id", ctx.organizationId),
    ctx.admin.from("calendar_events").select("*").eq("organization_id", ctx.organizationId),
  ]);

  const snapshot = {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    workspace: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      monthly_goal: org.monthly_goal,
    },
    data: {
      funnel_stages: stagesRes.data || [],
      clients: clientsRes.data || [],
      leads: leadsRes.data || [],
      crm_deals: dealsRes.data || [],
      monthly_goals: goalsRes.data || [],
      projects: projectsRes.data || [],
      project_tasks: tasksRes.data || [],
      project_billing_items: billingRes.data || [],
      calendar_events: eventsRes.data || [],
    },
  };

  const recordCounts = {
    clients: snapshot.data.clients.length,
    leads: snapshot.data.leads.length,
    deals: snapshot.data.crm_deals.length,
    projects: snapshot.data.projects.length,
    tasks: snapshot.data.project_tasks.length,
    events: snapshot.data.calendar_events.length,
  };

  const jsonString = JSON.stringify(snapshot, null, 2);
  const sizeBytes = Buffer.byteLength(jsonString, "utf8");

  const { data: inserted, error: insErr } = await ctx.admin
    .from("workspace_backups")
    .insert({
      organization_id: ctx.organizationId,
      created_by: ctx.userId,
      label: String(body.label || `Backup ${org.name}`),
      size_bytes: sizeBytes,
      record_counts: recordCounts,
      snapshot_json: snapshot,
    })
    .select("id, label, size_bytes, record_counts, created_at")
    .single();

  if (insErr) {
    return NextResponse.json({
      ok: true,
      backup: null,
      snapshot,
      warning: "Tabela workspace_backups ainda não criada no Supabase; download direto disponível.",
    });
  }

  return NextResponse.json({ ok: true, backup: inserted, snapshot });
}
