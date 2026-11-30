import fs from "fs";
import path from "path";
import assert from "assert";

const root = process.cwd();

// 1. Verificar migrations SQL aditivas e isolamento multi-tenant
const m1 = fs.readFileSync(path.join(root, "supabase/migrations/001_multi_tenant.sql"), "utf8");
const m2 = fs.readFileSync(path.join(root, "supabase/migrations/002_whatsapp_relational.sql"), "utf8");
const m3 = fs.readFileSync(path.join(root, "supabase/migrations/003_crm_and_modules.sql"), "utf8");
const combined = [m1, m2, m3].join("\n\n");

assert(!/\bDROP\s+TABLE\b/i.test(combined), "Nenhuma migration pode conter DROP TABLE");
assert(/create table if not exists public\.organizations\b/i.test(m1), "organizations ausente");
assert(/create table if not exists public\.organization_members\b/i.test(m1), "organization_members ausente");
assert(/create or replace function public\.user_org_ids\(\)/i.test(m1), "user_org_ids() ausente");
assert(/security definer/i.test(m1), "SECURITY DEFINER ausente em funções RLS");
assert(/drop constraint %I/i.test(m2) && /add primary key \(id\)/i.test(m2), "PK de whatsapp_connections deve migrar para id");

const requiredTables = [
  "whatsapp_contacts",
  "whatsapp_contact_identities",
  "whatsapp_chats",
  "whatsapp_messages",
  "whatsapp_labels",
  "whatsapp_chat_labels",
  "whatsapp_webhook_events",
  "whatsapp_audit_logs",
  "clients",
  "lead_columns",
  "leads",
  "projects",
  "project_deliverables",
  "invoices",
  "calendar_events",
  "contracts",
  "documents",
  "sop_categories",
  "sops",
  "whiteboards",
  "workspace_settings",
];

for (const tbl of requiredTables) {
  const re = new RegExp(`create table if not exists public\\.${tbl}\\b[\\s\\S]*?organization_id uuid`, "i");
  assert(re.test(combined), `Tabela ${tbl} precisa conter organization_id`);
}

// 2. Verificar que ON CONFLICT DO NOTHING não é usado silenciosamente no migrador
const migrator = fs.readFileSync(path.join(root, "lib/migration/v2-migrator.ts"), "utf8");
assert(!/ignoreDuplicates\s*:\s*true/i.test(migrator), "Migrador não pode usar ignoreDuplicates silencioso");
assert(/rollbackMigrationRun/.test(migrator), "Função de rollback ausente");
assert(/reconciliation_report/.test(migrator), "Relatório de reconciliação ausente");

// 3. Verificar correções críticas no evolution-client.ts
const evo = fs.readFileSync(path.join(root, "lib/whatsapp/evolution-client.ts"), "utf8");
assert(/MESSAGES_DELETE/.test(evo), "Evento MESSAGES_DELETE não tratado");
assert(/deletedMessageIds/.test(evo), "Tombstone de mensagens excluídas ausente");
assert(/await hydrateInstanceMetaFromSupabase/.test(evo), "Race condition na hidratação não corrigida");
assert(/recordWebhookIdempotency/.test(evo), "Idempotência de webhook ausente");
assert(/return 'failed'/.test(evo), "Mapeamento de status failed ausente");

console.log("ALL_V2_VERIFICATION_CHECKS_PASSED");
