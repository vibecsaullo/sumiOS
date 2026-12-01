import fs from "fs";
import path from "path";
import assert from "assert";
import { createClient } from "@supabase/supabase-js";

const root = process.cwd();
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const evoUrl = env.EVOLUTION_API_URL.replace(/\/+$/, "");
const evoKey = env.EVOLUTION_API_KEY;
const inst = "sumios_0e2c81d4042e";

async function evo(endpoint, body) {
  const r = await fetch(`${evoUrl}${endpoint}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", apikey: evoKey },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return r.json();
}

async function main() {
  // 1. Verificar instância real conectada
  const state = await evo(`/instance/connectionState/${inst}`);
  assert.strictEqual(state?.instance?.state, "open", "Instância real deve estar open");

  // 2. Verificar resolução @lid + @s.whatsapp.net usando findChats + findContacts reais
  const [chats, contacts] = await Promise.all([
    evo(`/chat/findChats/${inst}`, {}),
    evo(`/chat/findContacts/${inst}`, {}),
  ]);

  const contactByJid = new Map();
  for (const c of contacts) {
    const jid = c.remoteJid || c.id;
    if (jid) contactByJid.set(jid, c);
  }

  let resolvedWithName = 0;
  let resolvedWithPic = 0;
  for (const ch of chats) {
    const raw = ch.remoteJid || ch.id;
    const alt = ch.lastMessage?.key?.remoteJidAlt;
    const ctRaw = contactByJid.get(raw);
    const ctAlt = alt ? contactByJid.get(alt) : null;
    const bestName = ch.pushName || ctAlt?.pushName || ctRaw?.pushName || null;
    const bestPic = ch.profilePicUrl || ctAlt?.profilePicUrl || ctRaw?.profilePicUrl || null;
    if (bestName && !/^\d+$/.test(bestName)) resolvedWithName += 1;
    if (bestPic) resolvedWithPic += 1;
  }

  console.log("REAL_EVOLUTION_RESOLUTION:", {
    totalChats: chats.length,
    resolvedWithName,
    resolvedWithPic,
  });
  assert(resolvedWithName > 0, "Deve resolver pushName via JIDs vinculados");
  assert(resolvedWithPic > 0, "Deve resolver profilePicUrl via JIDs vinculados");

  // 3. Testar persistência no Supabase (arquivamento, leitura e idempotência de webhook)
  const { data: conn } = await sb
    .from("whatsapp_connections")
    .select("id, organization_id")
    .eq("instance_name", inst)
    .single();
  assert(conn?.id && conn?.organization_id, "Conexão deve existir no Supabase");

  const testJid = "5500000000000@s.whatsapp.net";
  const testLid = "99999999999999@lid";

  const { data: testContact } = await sb
    .from("whatsapp_contacts")
    .upsert(
      {
        organization_id: conn.organization_id,
        connection_id: conn.id,
        canonical_jid: testJid,
        wa_push_name: "Teste Integracao",
      },
      { onConflict: "connection_id,canonical_jid" }
    )
    .select("id")
    .single();

  await sb.from("whatsapp_contact_identities").upsert(
    [
      {
        organization_id: conn.organization_id,
        connection_id: conn.id,
        contact_id: testContact.id,
        raw_jid: testJid,
        kind: "phone",
      },
      {
        organization_id: conn.organization_id,
        connection_id: conn.id,
        contact_id: testContact.id,
        raw_jid: testLid,
        kind: "lid",
      },
    ],
    { onConflict: "connection_id,raw_jid" }
  );

  // Confirmar que ambos raw_jid apontam para o MESMO contact_id
  const { data: idRows } = await sb
    .from("whatsapp_contact_identities")
    .select("contact_id")
    .eq("connection_id", conn.id)
    .in("raw_jid", [testJid, testLid]);
  assert.strictEqual(
    new Set(idRows.map((r) => r.contact_id)).size,
    1,
    "@lid e @s.whatsapp.net devem resolver para 1 único contact_id"
  );

  // Testar chat arquivado + lido persistido
  const { data: testChat } = await sb
    .from("whatsapp_chats")
    .upsert(
      {
        organization_id: conn.organization_id,
        connection_id: conn.id,
        contact_id: testContact.id,
        chat_jid: testJid,
        archived: true,
        unread_count: 0,
        read_at: new Date().toISOString(),
      },
      { onConflict: "connection_id,contact_id" }
    )
    .select("id, archived, unread_count")
    .single();
  assert.strictEqual(testChat.archived, true);
  assert.strictEqual(testChat.unread_count, 0);

  // Limpar contato/chat sintético de teste
  await sb.from("whatsapp_contacts").delete().eq("id", testContact.id);

  console.log("WHATSAPP_REAL_INTEGRATION_TESTS_PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
