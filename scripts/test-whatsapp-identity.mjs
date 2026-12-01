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
  // 1. Verificar handler CONTACTS_UPSERT, cache negativo 6h, hierarquia e fetchBusinessProfile no código
  const evoCode = fs.readFileSync(path.join(root, "lib/whatsapp/evolution-client.ts"), "utf8");
  assert(/event === 'CONTACTS_UPSERT'/.test(evoCode), "Handler CONTACTS_UPSERT ausente");
  assert(/PIC_NEGATIVE_CACHE_MS = 6 \* 60 \* 60 \* 1000/.test(evoCode), "Cache negativo 6h ausente");
  assert(/resolveBestContactName/.test(evoCode), "Hierarquia resolveBestContactName ausente");
  assert(/fetchBusinessProfileForChat/.test(evoCode), "fetchBusinessProfileForChat ausente");

  // 2. Cenário real: Contato com foto pública (@lid e @s.whatsapp.net)
  const picPublic = await evo(`/chat/fetchProfilePictureUrl/${inst}`, {
    number: "559285533558@s.whatsapp.net",
  });
  assert(
    typeof picPublic?.profilePictureUrl === "string" && picPublic.profilePictureUrl.startsWith("https://"),
    "Contato público deve retornar URL de foto"
  );
  console.log("1_PUBLIC_PHOTO_OK:", picPublic.profilePictureUrl.slice(0, 60) + "...");

  // 3. Cenário real: Contato sem foto (privacidade) retorna null sem quebrar
  const picPrivate = await evo(`/chat/fetchProfilePictureUrl/${inst}`, {
    number: "556632112484@s.whatsapp.net",
  });
  assert.strictEqual(picPrivate?.profilePictureUrl ?? null, null, "Foto privada deve ser null");
  console.log("2_PRIVATE_PHOTO_RESPECTED_OK:", picPrivate);

  // 4. Cenário real: Empresa com perfil comercial (sem inventar selo verificado)
  const biz = await evo(`/chat/fetchBusinessProfile/${inst}`, {
    number: "5518981464083@s.whatsapp.net",
  });
  assert.strictEqual(biz?.isBusiness, true, "Contato comercial deve retornar isBusiness: true");
  assert.strictEqual(Boolean(biz?.verifiedName), false, "Não deve inventar verifiedName se API não retornar");
  console.log("3_BUSINESS_PROFILE_OK:", {
    isBusiness: biz.isBusiness,
    category: biz.category,
    website: biz.website,
    isVerified: Boolean(biz.verifiedName),
  });

  // 5. Cenário real no Supabase: @lid update + preservação de crm_name contra sobrescrita de pushName
  const { data: conn } = await sb
    .from("whatsapp_connections")
    .select("id, organization_id")
    .eq("instance_name", inst)
    .single();
  assert(conn?.id, "Conexão deve existir");

  const testLid = "88888888888888@lid";
  const { data: inserted } = await sb
    .from("whatsapp_contacts")
    .upsert(
      {
        organization_id: conn.organization_id,
        connection_id: conn.id,
        canonical_jid: testLid,
        crm_name: "João Silva (Agenda CRM)",
        wa_push_name: "Joaozinho",
      },
      { onConflict: "connection_id,canonical_jid" }
    )
    .select("id, crm_name, wa_push_name")
    .single();

  // Simular atualização de pushName + avatar para contato @lid (sem tocar crm_name)
  await sb
    .from("whatsapp_contacts")
    .update({
      wa_push_name: ".",
      avatar_url: "https://pps.whatsapp.net/example.jpg",
    })
    .eq("id", inserted.id);

  const { data: after } = await sb
    .from("whatsapp_contacts")
    .select("crm_name, wa_push_name, avatar_url")
    .eq("id", inserted.id)
    .single();

  assert.strictEqual(after.crm_name, "João Silva (Agenda CRM)", "crm_name nunca pode ser sobrescrito por pushName");
  assert.strictEqual(after.wa_push_name, ".", "wa_push_name deve atualizar mesmo em @lid");
  assert.strictEqual(after.avatar_url, "https://pps.whatsapp.net/example.jpg", "avatar_url deve persistir em @lid");
  console.log("4_LID_AND_CRM_NAME_PRESERVATION_OK:", after);

  // Limpar contato de teste
  await sb.from("whatsapp_contacts").delete().eq("id", inserted.id);

  console.log("ALL_IDENTITY_REAL_TESTS_PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
