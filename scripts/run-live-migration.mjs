import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const envPath = path.join(process.cwd(), ".env.local");
const env = Object.fromEntries(
  fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const emptyStats = () => ({
  sourceCount: 0,
  migrated: 0,
  updated: 0,
  skipped: 0,
  duplicated: 0,
  failed: 0,
  errors: [],
});

const toIsoOrNull = (val) => {
  if (typeof val !== "string" || !val.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d.toISOString();
};

const toDateOrNull = (val) => {
  if (typeof val !== "string" || !val.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(val.trim())) return val.trim().slice(0, 10);
  return null;
};

async function main() {
  const [profilesRes, kvRes, emailRes, wppRes] = await Promise.all([
    admin.from("profiles").select("*"),
    admin.from("workspace_kv").select("*"),
    admin.from("email_connections").select("*"),
    admin.from("whatsapp_connections").select("*"),
  ]);

  const backupSnapshot = {
    captured_at: new Date().toISOString(),
    profiles: profilesRes.data || [],
    workspace_kv: kvRes.data || [],
    email_connections: emailRes.data || [],
    whatsapp_connections: wppRes.data || [],
  };

  const firstUserId = profilesRes.data?.[0]?.id || null;

  const { data: runRow, error: runErr } = await admin
    .from("migration_runs")
    .insert({
      migration_name: "sumios_v2_initial_live_migration",
      status: "running",
      backup_snapshot: backupSnapshot,
      executed_by: firstUserId,
    })
    .select("id")
    .single();

  if (runErr) throw new Error(runErr.message);

  const report = {
    runId: runRow.id,
    executedAt: new Date().toISOString(),
    usersProcessed: 0,
    organizationsEnsured: 0,
    modules: {
      clients: emptyStats(),
      lead_columns: emptyStats(),
      leads: emptyStats(),
      projects: emptyStats(),
      invoices: emptyStats(),
      calendar_events: emptyStats(),
      contracts: emptyStats(),
      documents: emptyStats(),
      sop_categories: emptyStats(),
      sops: emptyStats(),
      whiteboards: emptyStats(),
      whatsapp_connections: emptyStats(),
      email_connections: emptyStats(),
    },
  };

  const orgByUserId = new Map();
  for (const prof of profilesRes.data || []) {
    report.usersProcessed += 1;
    const { data: existingMember } = await admin
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", prof.id)
      .limit(1)
      .maybeSingle();

    if (existingMember?.organization_id) {
      orgByUserId.set(prof.id, existingMember.organization_id);
      report.organizationsEnsured += 1;
      continue;
    }

    const orgName =
      prof.studio_name?.trim() ||
      (prof.full_name?.trim() ? `Estúdio de ${prof.full_name.trim().split(" ")[0]}` : "Estúdio Principal");
    const slug = `org-${prof.id.replace(/-/g, "")}`;

    const { data: orgRow, error: orgErr } = await admin
      .from("organizations")
      .upsert(
        {
          name: orgName,
          slug,
          monthly_goal: Number(prof.monthly_goal || 0),
          created_by: prof.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "slug" }
      )
      .select("id")
      .single();

    if (orgErr) throw new Error(orgErr.message);

    await admin.from("organization_members").upsert(
      {
        organization_id: orgRow.id,
        user_id: prof.id,
        role: "owner",
        invited_by: prof.id,
      },
      { onConflict: "organization_id,user_id" }
    );

    await admin
      .from("profiles")
      .update({ default_organization_id: orgRow.id })
      .eq("id", prof.id);

    orgByUserId.set(prof.id, orgRow.id);
    report.organizationsEnsured += 1;
  }

  const kvByUser = new Map();
  for (const row of kvRes.data || []) {
    if (!kvByUser.has(row.user_id)) kvByUser.set(row.user_id, {});
    kvByUser.get(row.user_id)[row.storage_key] = row.data;
  }

  for (const [userId, store] of kvByUser.entries()) {
    const orgId = orgByUserId.get(userId);
    if (!orgId) continue;

    const clientUuidByName = new Map();
    const leadColUuidByExternal = new Map();
    const leadUuidByExternal = new Map();
    const projectUuidByExternal = new Map();
    const sopCatUuidByExternal = new Map();

    // Clients
    const rawClients = Array.isArray(store["@sumios:clients-v2"]) ? store["@sumios:clients-v2"] : [];
    for (const c of rawClients) {
      report.modules.clients.sourceCount += 1;
      const extId = String(c?.id || "").trim();
      if (!extId || !c?.name) {
        report.modules.clients.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("clients").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const { data: saved, error } = await admin
        .from("clients")
        .upsert(
          {
            organization_id: orgId,
            external_id: extId,
            created_by: userId,
            name: String(c.name),
            contact_name: String(c.contact || ""),
            email: String(c.email || ""),
            phone: String(c.phone || ""),
            document: String(c.document || ""),
            segment: String(c.segment || "Outro"),
            status: ["ativo", "negociacao", "pausado", "inativo"].includes(c.status) ? c.status : "ativo",
            manual_billed: Number(c.manualBilled || 0),
            notes: String(c.notes || ""),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        )
        .select("id")
        .single();
      if (error || !saved?.id) {
        report.modules.clients.failed += 1;
        report.modules.clients.errors.push({ externalId: extId, reason: error?.message });
      } else {
        if (ex?.id) report.modules.clients.updated += 1;
        else report.modules.clients.migrated += 1;
        clientUuidByName.set(String(c.name).trim().toLowerCase(), saved.id);
      }
    }

    // Lead Columns
    const rawCols = Array.isArray(store["@sumios:leads-columns-v2"]) ? store["@sumios:leads-columns-v2"] : [];
    for (let i = 0; i < rawCols.length; i++) {
      const col = rawCols[i];
      report.modules.lead_columns.sourceCount += 1;
      const extId = String(col?.id || "").trim();
      if (!extId || !col?.title) {
        report.modules.lead_columns.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("lead_columns").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const { data: saved, error } = await admin
        .from("lead_columns")
        .upsert(
          {
            organization_id: orgId,
            external_id: extId,
            title: String(col.title),
            subtitle: String(col.subtitle || ""),
            dot_color: String(col.dotColor || "#6c63ff"),
            sort_order: Number(col.order ?? i),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        )
        .select("id")
        .single();
      if (error || !saved?.id) {
        report.modules.lead_columns.failed += 1;
        report.modules.lead_columns.errors.push({ externalId: extId, reason: error?.message });
      } else {
        if (ex?.id) report.modules.lead_columns.updated += 1;
        else report.modules.lead_columns.migrated += 1;
        leadColUuidByExternal.set(extId, saved.id);
      }
    }

    // Leads
    const rawLeads = Array.isArray(store["@sumios:leads-data-v2"]) ? store["@sumios:leads-data-v2"] : [];
    const fallbackCol = Array.from(leadColUuidByExternal.values())[0] || null;
    for (const l of rawLeads) {
      report.modules.leads.sourceCount += 1;
      const extId = String(l?.id || "").trim();
      const colUuid = leadColUuidByExternal.get(String(l?.columnId || "")) || fallbackCol;
      if (!extId || !l?.title || !colUuid) {
        report.modules.leads.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("leads").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const matchedClientId = l.clientName ? clientUuidByName.get(String(l.clientName).trim().toLowerCase()) || null : null;
      const { data: saved, error } = await admin
        .from("leads")
        .upsert(
          {
            organization_id: orgId,
            external_id: extId,
            column_id: colUuid,
            client_id: matchedClientId,
            created_by: userId,
            title: String(l.title),
            client_name: String(l.clientName || ""),
            value: Number(l.value || 0),
            source: String(l.source || "WhatsApp"),
            phone: String(l.phone || ""),
            whatsapp_chat_jid: l.whatsappChatId ? String(l.whatsappChatId) : null,
            notes: String(l.notes || ""),
            updated_label: String(l.updatedAt || ""),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        )
        .select("id")
        .single();
      if (error || !saved?.id) {
        report.modules.leads.failed += 1;
        report.modules.leads.errors.push({ externalId: extId, reason: error?.message });
      } else {
        if (ex?.id) report.modules.leads.updated += 1;
        else report.modules.leads.migrated += 1;
        leadUuidByExternal.set(extId, saved.id);
      }
    }

    // Projects
    const rawProjects = Array.isArray(store["@sumios:studio-projects-v2"]) ? store["@sumios:studio-projects-v2"] : [];
    for (const p of rawProjects) {
      report.modules.projects.sourceCount += 1;
      const extId = String(p?.id || "").trim();
      if (!extId || !p?.title) {
        report.modules.projects.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("projects").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const matchedClientId = p.clientName ? clientUuidByName.get(String(p.clientName).trim().toLowerCase()) || null : null;
      const matchedLeadId = p.sourceLeadId ? leadUuidByExternal.get(String(p.sourceLeadId)) || null : null;
      const { data: saved, error } = await admin
        .from("projects")
        .upsert(
          {
            organization_id: orgId,
            external_id: extId,
            client_id: matchedClientId,
            source_lead_id: matchedLeadId,
            created_by: userId,
            title: String(p.title),
            client_name: String(p.clientName || ""),
            column_id: ["iniciacao", "desenvolvimento", "aguardando", "finalizado"].includes(p.columnId) ? p.columnId : "iniciacao",
            project_type: ["design", "dev", "branding", "other"].includes(p.projectType) ? p.projectType : "other",
            amount: Number(p.amount || 0),
            paid_amount: Number(p.paidAmount || 0),
            payment_status: ["pago", "pendente", "parcelado"].includes(p.paymentStatus) ? p.paymentStatus : "pendente",
            start_date: toDateOrNull(p.startDate),
            due_date: toDateOrNull(p.dueDate),
            priority_tag: String(p.priorityTag || ""),
            notes: String(p.notes || ""),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        )
        .select("id")
        .single();
      if (error || !saved?.id) {
        report.modules.projects.failed += 1;
        report.modules.projects.errors.push({ externalId: extId, reason: error?.message });
      } else {
        if (ex?.id) report.modules.projects.updated += 1;
        else report.modules.projects.migrated += 1;
        projectUuidByExternal.set(extId, saved.id);
      }
    }

    // Invoices
    const rawInvoices = Array.isArray(store["@sumios:finance-invoices-v2"]) ? store["@sumios:finance-invoices-v2"] : [];
    for (const inv of rawInvoices) {
      report.modules.invoices.sourceCount += 1;
      const extId = String(inv?.id || "").trim();
      if (!extId || !inv?.description) {
        report.modules.invoices.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("invoices").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const matchedClientId = inv.clientName ? clientUuidByName.get(String(inv.clientName).trim().toLowerCase()) || null : null;
      const matchedProjId = inv.sourceProjectId ? projectUuidByExternal.get(String(inv.sourceProjectId)) || null : null;
      const { error } = await admin.from("invoices").upsert(
        {
          organization_id: orgId,
          external_id: extId,
          client_id: matchedClientId,
          source_project_id: matchedProjId,
          created_by: userId,
          kind: inv.kind === "expense" ? "expense" : "income",
          client_name: String(inv.clientName || ""),
          description: String(inv.description),
          category: String(inv.category || "Projeto"),
          amount: Number(inv.amount || 0),
          due_date: toDateOrNull(inv.dueDate),
          status: ["pending", "received", "overdue"].includes(inv.status) ? inv.status : "pending",
          received_at: toIsoOrNull(inv.receivedAt),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,external_id" }
      );
      if (error) {
        report.modules.invoices.failed += 1;
        report.modules.invoices.errors.push({ externalId: extId, reason: error.message });
      } else if (ex?.id) report.modules.invoices.updated += 1;
      else report.modules.invoices.migrated += 1;
    }

    // SOP categories & SOPs
    const rawCats = Array.isArray(store["@sumios:sop-categories"]) ? store["@sumios:sop-categories"] : [];
    for (let i = 0; i < rawCats.length; i++) {
      const cat = rawCats[i];
      report.modules.sop_categories.sourceCount += 1;
      const extId = String(cat?.id || "").trim();
      if (!extId) {
        report.modules.sop_categories.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("sop_categories").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const { data: saved, error } = await admin
        .from("sop_categories")
        .upsert(
          { organization_id: orgId, external_id: extId, code: String(cat.code || "01"), title: String(cat.title || "Categoria"), sort_order: i },
          { onConflict: "organization_id,external_id" }
        )
        .select("id")
        .single();
      if (error || !saved?.id) report.modules.sop_categories.failed += 1;
      else {
        if (ex?.id) report.modules.sop_categories.updated += 1;
        else report.modules.sop_categories.migrated += 1;
        sopCatUuidByExternal.set(extId, saved.id);
      }
    }

    const rawSops = Array.isArray(store["@sumios:sops"]) ? store["@sumios:sops"] : [];
    for (const sop of rawSops) {
      report.modules.sops.sourceCount += 1;
      const extId = String(sop?.id || "").trim();
      if (!extId || !sop?.title) {
        report.modules.sops.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("sops").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const { error } = await admin.from("sops").upsert(
        {
          organization_id: orgId,
          external_id: extId,
          category_id: sopCatUuidByExternal.get(String(sop.categoryId || "")) || null,
          created_by: userId,
          title: String(sop.title),
          estimated_time: String(sop.estimatedTime || "15 min"),
          area_tag: String(sop.areaTag || "Operacional"),
          tag_color: String(sop.tagColor || "lavender"),
          description: String(sop.description || ""),
          alert_note: sop.alertNote ? String(sop.alertNote) : null,
          steps: Array.isArray(sop.steps) ? sop.steps : [],
          detailed_content: sop.detailedContent ? String(sop.detailedContent) : null,
          updated_label: String(sop.updatedAt || ""),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,external_id" }
      );
      if (error) report.modules.sops.failed += 1;
      else if (ex?.id) report.modules.sops.updated += 1;
      else report.modules.sops.migrated += 1;
    }

    // Whiteboards
    const rawBoards = Array.isArray(store["@sumios:whiteboards"]) ? store["@sumios:whiteboards"] : [];
    const activeBoardId = store["@sumios:active_board_id"];
    for (const b of rawBoards) {
      report.modules.whiteboards.sourceCount += 1;
      const extId = String(b?.id || "").trim();
      if (!extId) {
        report.modules.whiteboards.skipped += 1;
        continue;
      }
      const { data: ex } = await admin.from("whiteboards").select("id").eq("organization_id", orgId).eq("external_id", extId).maybeSingle();
      const { error } = await admin.from("whiteboards").upsert(
        {
          organization_id: orgId,
          external_id: extId,
          created_by: userId,
          title: String(b.title || b.name || "Quadro"),
          board_data: b,
          is_active: activeBoardId === extId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,external_id" }
      );
      if (error) report.modules.whiteboards.failed += 1;
      else if (ex?.id) report.modules.whiteboards.updated += 1;
      else report.modules.whiteboards.migrated += 1;
    }
  }

  for (const w of wppRes.data || []) {
    report.modules.whatsapp_connections.sourceCount += 1;
    const orgId = w.organization_id || (w.user_id ? orgByUserId.get(w.user_id) : null);
    if (!orgId) {
      report.modules.whatsapp_connections.skipped += 1;
      continue;
    }
    const { error } = await admin
      .from("whatsapp_connections")
      .update({ organization_id: orgId, created_by: w.created_by || w.user_id })
      .eq("instance_name", w.instance_name);
    if (error) report.modules.whatsapp_connections.failed += 1;
    else report.modules.whatsapp_connections.updated += 1;
  }

  for (const em of emailRes.data || []) {
    report.modules.email_connections.sourceCount += 1;
    const orgId = em.organization_id || (em.user_id ? orgByUserId.get(em.user_id) : null);
    if (!orgId) {
      report.modules.email_connections.skipped += 1;
      continue;
    }
    const { error } = await admin
      .from("email_connections")
      .update({ organization_id: orgId })
      .eq("id", em.id);
    if (error) report.modules.email_connections.failed += 1;
    else report.modules.email_connections.updated += 1;
  }

  await admin
    .from("migration_runs")
    .update({
      status: "completed",
      reconciliation_report: report,
      completed_at: new Date().toISOString(),
    })
    .eq("id", runRow.id);

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
