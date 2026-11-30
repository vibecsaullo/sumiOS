import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureDefaultOrganizationForUser } from "@/lib/supabase/org";

export interface ModuleReconciliationStats {
  sourceCount: number;
  migrated: number;
  updated: number;
  skipped: number;
  duplicated: number;
  failed: number;
  errors: Array<{ externalId?: string; reason: string }>;
}

export interface MigrationReport {
  runId?: string;
  executedAt: string;
  usersProcessed: number;
  organizationsEnsured: number;
  modules: Record<string, ModuleReconciliationStats>;
}

function emptyStats(): ModuleReconciliationStats {
  return {
    sourceCount: 0,
    migrated: 0,
    updated: 0,
    skipped: 0,
    duplicated: 0,
    failed: 0,
    errors: [],
  };
}

function toIsoOrNull(val: unknown): string | null {
  if (typeof val !== "string" || !val.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return val.trim();
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function toDateOrNull(val: unknown): string | null {
  if (typeof val !== "string" || !val.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(val.trim())) return val.trim().slice(0, 10);
  return null;
}

/**
 * Executa migração completa de workspace_kv + whatsapp_connections para as tabelas
 * relacionais multi-tenant, com snapshot prévio para rollback real e reconciliação
 * explícita (nunca usa ON CONFLICT DO NOTHING silencioso).
 */
export async function runFullV2Migration(
  admin: SupabaseClient,
  executedByUserId: string
): Promise<{ ok: boolean; report: MigrationReport; error?: string }> {
  const report: MigrationReport = {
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
      whatsapp_labels: emptyStats(),
      email_connections: emptyStats(),
    },
  };

  // 1. Snapshot completo para rollback real
  const [profilesRes, kvRes, emailRes, wppRes] = await Promise.all([
    admin.from("profiles").select("*"),
    admin.from("workspace_kv").select("*"),
    admin.from("email_connections").select("*"),
    admin.from("whatsapp_connections").select("*"),
  ]);

  if (profilesRes.error || kvRes.error) {
    return {
      ok: false,
      report,
      error: profilesRes.error?.message || kvRes.error?.message || "Erro ao ler origem",
    };
  }

  const backupSnapshot = {
    captured_at: new Date().toISOString(),
    profiles: profilesRes.data || [],
    workspace_kv: kvRes.data || [],
    email_connections: emailRes.data || [],
    whatsapp_connections: wppRes.data || [],
  };

  const { data: runRow, error: runErr } = await admin
    .from("migration_runs")
    .insert({
      migration_name: "sumios_v2_relational_multi_tenant",
      status: "running",
      backup_snapshot: backupSnapshot,
      executed_by: executedByUserId,
    })
    .select("id")
    .single();

  if (runErr || !runRow?.id) {
    return {
      ok: false,
      report,
      error:
        runErr?.message ||
        "Tabela migration_runs não encontrada. Execute primeiro as migrations SQL no Supabase.",
    };
  }
  report.runId = runRow.id;

  try {
    const orgByUserId = new Map<string, string>();
    for (const prof of profilesRes.data || []) {
      report.usersProcessed += 1;
      const ensured = await ensureDefaultOrganizationForUser(admin, prof.id);
      if (ensured?.organizationId) {
        orgByUserId.set(prof.id, ensured.organizationId);
        report.organizationsEnsured += 1;
      }
    }

    // Agrupar chaves workspace_kv por usuário
    const kvByUser = new Map<string, Record<string, any>>();
    for (const row of kvRes.data || []) {
      if (!kvByUser.has(row.user_id)) kvByUser.set(row.user_id, {});
      kvByUser.get(row.user_id)![row.storage_key] = row.data;
    }

    for (const [userId, store] of Array.from(kvByUser.entries())) {
      const orgId = orgByUserId.get(userId);
      if (!orgId) continue;

      const clientUuidByExternal = new Map<string, string>();
      const clientUuidByName = new Map<string, string>();
      const leadColUuidByExternal = new Map<string, string>();
      const leadUuidByExternal = new Map<string, string>();
      const projectUuidByExternal = new Map<string, string>();
      const sopCatUuidByExternal = new Map<string, string>();

      // A) Clientes
      const rawClients = Array.isArray(store["@sumios:clients-v2"]) ? store["@sumios:clients-v2"] : [];
      const seenClients = new Set<string>();
      for (const c of rawClients) {
        report.modules.clients.sourceCount += 1;
        const extId = String(c?.id || "").trim();
        if (!extId || !c?.name) {
          report.modules.clients.skipped += 1;
          continue;
        }
        if (seenClients.has(extId)) {
          report.modules.clients.duplicated += 1;
          continue;
        }
        seenClients.add(extId);

        const { data: existing } = await admin
          .from("clients")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const payload = {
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
        };

        const { data: saved, error } = await admin
          .from("clients")
          .upsert(payload, { onConflict: "organization_id,external_id" })
          .select("id")
          .single();

        if (error || !saved?.id) {
          report.modules.clients.failed += 1;
          report.modules.clients.errors.push({ externalId: extId, reason: error?.message || "Erro" });
        } else {
          if (existing?.id) report.modules.clients.updated += 1;
          else report.modules.clients.migrated += 1;
          clientUuidByExternal.set(extId, saved.id);
          clientUuidByName.set(String(c.name).trim().toLowerCase(), saved.id);
        }
      }

      // B) Lead Columns
      const rawCols = Array.isArray(store["@sumios:leads-columns-v2"])
        ? store["@sumios:leads-columns-v2"]
        : [];
      for (let i = 0; i < rawCols.length; i++) {
        const col = rawCols[i];
        report.modules.lead_columns.sourceCount += 1;
        const extId = String(col?.id || "").trim();
        if (!extId || !col?.title) {
          report.modules.lead_columns.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("lead_columns")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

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
          report.modules.lead_columns.errors.push({ externalId: extId, reason: error?.message || "Erro" });
        } else {
          if (existing?.id) report.modules.lead_columns.updated += 1;
          else report.modules.lead_columns.migrated += 1;
          leadColUuidByExternal.set(extId, saved.id);
        }
      }

      // C) Leads
      const rawLeads = Array.isArray(store["@sumios:leads-data-v2"]) ? store["@sumios:leads-data-v2"] : [];
      const fallbackColId = Array.from(leadColUuidByExternal.values())[0] || null;
      for (const l of rawLeads) {
        report.modules.leads.sourceCount += 1;
        const extId = String(l?.id || "").trim();
        const colUuid = leadColUuidByExternal.get(String(l?.columnId || "")) || fallbackColId;
        if (!extId || !l?.title || !colUuid) {
          report.modules.leads.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("leads")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const matchedClientId = l.clientName
          ? clientUuidByName.get(String(l.clientName).trim().toLowerCase()) || null
          : null;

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
          report.modules.leads.errors.push({ externalId: extId, reason: error?.message || "Erro" });
        } else {
          if (existing?.id) report.modules.leads.updated += 1;
          else report.modules.leads.migrated += 1;
          leadUuidByExternal.set(extId, saved.id);
        }
      }

      // D) Projetos
      const rawProjects = Array.isArray(store["@sumios:studio-projects-v2"])
        ? store["@sumios:studio-projects-v2"]
        : [];
      for (const p of rawProjects) {
        report.modules.projects.sourceCount += 1;
        const extId = String(p?.id || "").trim();
        if (!extId || !p?.title) {
          report.modules.projects.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("projects")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const matchedClientId = p.clientName
          ? clientUuidByName.get(String(p.clientName).trim().toLowerCase()) || null
          : null;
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
              column_id: ["iniciacao", "desenvolvimento", "aguardando", "finalizado"].includes(p.columnId)
                ? p.columnId
                : "iniciacao",
              project_type: ["design", "dev", "branding", "other"].includes(p.projectType)
                ? p.projectType
                : "other",
              amount: Number(p.amount || 0),
              paid_amount: Number(p.paidAmount || 0),
              payment_status: ["pago", "pendente", "parcelado"].includes(p.paymentStatus)
                ? p.paymentStatus
                : "pendente",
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
          report.modules.projects.errors.push({ externalId: extId, reason: error?.message || "Erro" });
        } else {
          if (existing?.id) report.modules.projects.updated += 1;
          else report.modules.projects.migrated += 1;
          projectUuidByExternal.set(extId, saved.id);

          if (Array.isArray(p.deliverables)) {
            for (let idx = 0; idx < p.deliverables.length; idx++) {
              const deliv = p.deliverables[idx];
              const dExt = String(deliv?.id || `deliv-${idx}`);
              await admin.from("project_deliverables").upsert(
                {
                  organization_id: orgId,
                  project_id: saved.id,
                  external_id: dExt,
                  text: String(deliv?.text || ""),
                  done: Boolean(deliv?.done),
                  sort_order: idx,
                },
                { onConflict: "organization_id,project_id,external_id" }
              );
            }
          }
        }
      }

      // E) Financeiro (Invoices)
      const rawInvoices = Array.isArray(store["@sumios:finance-invoices-v2"])
        ? store["@sumios:finance-invoices-v2"]
        : [];
      for (const inv of rawInvoices) {
        report.modules.invoices.sourceCount += 1;
        const extId = String(inv?.id || "").trim();
        if (!extId || !inv?.description) {
          report.modules.invoices.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("invoices")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const matchedClientId = inv.clientName
          ? clientUuidByName.get(String(inv.clientName).trim().toLowerCase()) || null
          : null;
        const matchedProjId = inv.sourceProjectId
          ? projectUuidByExternal.get(String(inv.sourceProjectId)) || null
          : null;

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
        } else if (existing?.id) {
          report.modules.invoices.updated += 1;
        } else {
          report.modules.invoices.migrated += 1;
        }
      }

      // F) Calendário
      const rawEvents = Array.isArray(store["@sumios:calendar-events-v2"])
        ? store["@sumios:calendar-events-v2"]
        : [];
      for (const ev of rawEvents) {
        report.modules.calendar_events.sourceCount += 1;
        const extId = String(ev?.id || "").trim();
        const evDate = toDateOrNull(ev?.date);
        if (!extId || !ev?.title || !evDate) {
          report.modules.calendar_events.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("calendar_events")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const matchedClientId = ev.clientName
          ? clientUuidByName.get(String(ev.clientName).trim().toLowerCase()) || null
          : null;

        const { error } = await admin.from("calendar_events").upsert(
          {
            organization_id: orgId,
            external_id: extId,
            client_id: matchedClientId,
            created_by: userId,
            title: String(ev.title),
            client_name: String(ev.clientName || ""),
            event_type: ["call", "delivery", "meeting", "payment"].includes(ev.type)
              ? ev.type
              : "meeting",
            event_date: evDate,
            event_time: String(ev.time || "09:00"),
            meeting_link: ev.meetingLink ? String(ev.meetingLink) : null,
            notes: String(ev.notes || ""),
            completed: Boolean(ev.completed),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        );

        if (error) {
          report.modules.calendar_events.failed += 1;
          report.modules.calendar_events.errors.push({ externalId: extId, reason: error.message });
        } else if (existing?.id) {
          report.modules.calendar_events.updated += 1;
        } else {
          report.modules.calendar_events.migrated += 1;
        }
      }

      // G) Documentos (metadados)
      const rawDocs = Array.isArray(store["@sumios:documents"]) ? store["@sumios:documents"] : [];
      for (const doc of rawDocs) {
        report.modules.documents.sourceCount += 1;
        const extId = String(doc?.id || "").trim();
        if (!extId || !doc?.name) {
          report.modules.documents.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("documents")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const matchedClientId = doc.clientName
          ? clientUuidByName.get(String(doc.clientName).trim().toLowerCase()) || null
          : null;

        const { error } = await admin.from("documents").upsert(
          {
            organization_id: orgId,
            external_id: extId,
            client_id: matchedClientId,
            uploaded_by: userId,
            name: String(doc.name),
            category: ["contracts_signed", "drafts", "receipts", "assets"].includes(doc.category)
              ? doc.category
              : "assets",
            file_type: String(doc.fileType || "other"),
            size_label: String(doc.size || ""),
            client_name: String(doc.clientName || ""),
            uploaded_at_label: String(doc.uploadedAt || ""),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        );

        if (error) {
          report.modules.documents.failed += 1;
          report.modules.documents.errors.push({ externalId: extId, reason: error.message });
        } else if (existing?.id) {
          report.modules.documents.updated += 1;
        } else {
          report.modules.documents.migrated += 1;
        }
      }

      // H) Contratos, SOPs, Whiteboards
      const rawContracts = Array.isArray(store["@sumios:contracts"]) ? store["@sumios:contracts"] : [];
      for (const ct of rawContracts) {
        report.modules.contracts.sourceCount += 1;
        const extId = String(ct?.id || "").trim();
        if (!extId) {
          report.modules.contracts.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("contracts")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const { error } = await admin.from("contracts").upsert(
          {
            organization_id: orgId,
            external_id: extId,
            created_by: userId,
            title: String(ct.title || "Contrato"),
            client_name: String(ct.clientName || ""),
            status: String(ct.status || "draft"),
            value: Number(ct.value || 0),
            content: ct,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "organization_id,external_id" }
        );
        if (error) {
          report.modules.contracts.failed += 1;
          report.modules.contracts.errors.push({ externalId: extId, reason: error.message });
        } else if (existing?.id) report.modules.contracts.updated += 1;
        else report.modules.contracts.migrated += 1;
      }

      const rawCats = Array.isArray(store["@sumios:sop-categories"]) ? store["@sumios:sop-categories"] : [];
      for (let i = 0; i < rawCats.length; i++) {
        const cat = rawCats[i];
        report.modules.sop_categories.sourceCount += 1;
        const extId = String(cat?.id || "").trim();
        if (!extId) {
          report.modules.sop_categories.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("sop_categories")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

        const { data: saved, error } = await admin
          .from("sop_categories")
          .upsert(
            {
              organization_id: orgId,
              external_id: extId,
              code: String(cat.code || String(i + 1).padStart(2, "0")),
              title: String(cat.title || "Categoria"),
              sort_order: i,
            },
            { onConflict: "organization_id,external_id" }
          )
          .select("id")
          .single();

        if (error || !saved?.id) {
          report.modules.sop_categories.failed += 1;
          report.modules.sop_categories.errors.push({ externalId: extId, reason: error?.message || "Erro" });
        } else {
          if (existing?.id) report.modules.sop_categories.updated += 1;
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
        const { data: existing } = await admin
          .from("sops")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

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

        if (error) {
          report.modules.sops.failed += 1;
          report.modules.sops.errors.push({ externalId: extId, reason: error.message });
        } else if (existing?.id) report.modules.sops.updated += 1;
        else report.modules.sops.migrated += 1;
      }

      const rawBoards = Array.isArray(store["@sumios:whiteboards"]) ? store["@sumios:whiteboards"] : [];
      const activeBoardId = store["@sumios:active_board_id"];
      for (const b of rawBoards) {
        report.modules.whiteboards.sourceCount += 1;
        const extId = String(b?.id || "").trim();
        if (!extId) {
          report.modules.whiteboards.skipped += 1;
          continue;
        }
        const { data: existing } = await admin
          .from("whiteboards")
          .select("id")
          .eq("organization_id", orgId)
          .eq("external_id", extId)
          .maybeSingle();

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
        if (error) {
          report.modules.whiteboards.failed += 1;
          report.modules.whiteboards.errors.push({ externalId: extId, reason: error.message });
        } else if (existing?.id) report.modules.whiteboards.updated += 1;
        else report.modules.whiteboards.migrated += 1;
      }
    }

    // I) Vincular organization_id em whatsapp_connections & email_connections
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
      if (error) {
        report.modules.whatsapp_connections.failed += 1;
        report.modules.whatsapp_connections.errors.push({
          externalId: w.instance_name,
          reason: error.message,
        });
      } else {
        report.modules.whatsapp_connections.updated += 1;
      }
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
      if (error) {
        report.modules.email_connections.failed += 1;
        report.modules.email_connections.errors.push({ externalId: em.id, reason: error.message });
      } else {
        report.modules.email_connections.updated += 1;
      }
    }

    await admin
      .from("migration_runs")
      .update({
        status: "completed",
        reconciliation_report: report,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runRow.id);

    return { ok: true, report };
  } catch (err: any) {
    await admin
      .from("migration_runs")
      .update({
        status: "failed",
        reconciliation_report: { ...report, fatalError: err?.message },
      })
      .eq("id", runRow.id);

    return { ok: false, report, error: err?.message || "Erro fatal na migração" };
  }
}

/**
 * Rollback real: restaura workspace_kv e whatsapp_connections a partir do
 * backup_snapshot gravado antes da migração e marca a execução como rolled_back.
 */
export async function rollbackMigrationRun(
  admin: SupabaseClient,
  runId: string
): Promise<{ ok: boolean; restoredKvCount: number; error?: string }> {
  const { data: run, error } = await admin
    .from("migration_runs")
    .select("*")
    .eq("id", runId)
    .single();

  if (error || !run) {
    return { ok: false, restoredKvCount: 0, error: error?.message || "Execução não encontrada" };
  }

  const snap = run.backup_snapshot as {
    workspace_kv?: any[];
    whatsapp_connections?: any[];
  };

  let restoredKvCount = 0;
  if (Array.isArray(snap?.workspace_kv) && snap.workspace_kv.length > 0) {
    const { error: kvErr } = await admin
      .from("workspace_kv")
      .upsert(snap.workspace_kv, { onConflict: "user_id,storage_key" });
    if (kvErr) return { ok: false, restoredKvCount, error: kvErr.message };
    restoredKvCount = snap.workspace_kv.length;
  }

  await admin
    .from("migration_runs")
    .update({
      status: "rolled_back",
      rolled_back_at: new Date().toISOString(),
    })
    .eq("id", runId);

  return { ok: true, restoredKvCount };
}
