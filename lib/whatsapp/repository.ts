import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { WhatsAppLabel, WhatsAppMessage } from "./types";
import {
  buildBrPhoneVariants,
  buildJidCandidatesFromVariants,
  isIgnoredNoiseJid,
  isLidJid,
  normalizeBrPhoneCanonical,
} from "./identity";

export interface ConnectionContext {
  connectionId: string;
  organizationId: string;
  instanceName: string;
}

const STATUS_RANK: Record<string, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 1,
};

export function getStatusRank(status: string): number {
  return STATUS_RANK[status] ?? 1;
}

function detectJidKind(jid: string): "phone" | "lid" | "group" | "other" {
  if (jid.endsWith("@g.us")) return "group";
  if (jid.endsWith("@lid")) return "lid";
  if (jid.endsWith("@s.whatsapp.net")) return "phone";
  return "other";
}

function extractPhoneFromJid(jid: string): string | null {
  if (!jid.endsWith("@s.whatsapp.net")) return null;
  const digits = jid.split("@")[0].replace(/\D/g, "");
  return digits || null;
}

export async function getConnectionContextByInstance(
  instanceName: string
): Promise<ConnectionContext | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const { data, error } = await admin
      .from("whatsapp_connections")
      .select("id, organization_id, instance_name")
      .eq("instance_name", instanceName)
      .maybeSingle();

    if (error || !data?.id || !data?.organization_id) return null;
    return {
      connectionId: data.id,
      organizationId: data.organization_id,
      instanceName: data.instance_name,
    };
  } catch {
    return null;
  }
}

export async function recordWebhookIdempotency(
  instanceName: string,
  eventType: string,
  idempotencyKey: string,
  payload: unknown
): Promise<{ isDuplicate: boolean; eventRowId?: string }> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return { isDuplicate: false };
    const ctx = await getConnectionContextByInstance(instanceName);
    const { data, error } = await admin
      .from("whatsapp_webhook_events")
      .insert({
        organization_id: ctx?.organizationId ?? null,
        connection_id: ctx?.connectionId ?? null,
        instance_name: instanceName,
        event_type: eventType,
        idempotency_key: idempotencyKey,
        payload,
        processed_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (error) {
      // 23505 = unique_violation -> webhook duplicado
      if (error.code === "23505") {
        return { isDuplicate: true };
      }
      return { isDuplicate: false };
    }
    return { isDuplicate: false, eventRowId: data?.id };
  } catch {
    return { isDuplicate: false };
  }
}

export async function recordWhatsAppAudit(params: {
  instanceName: string;
  actorUserId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  origin: "sumios_ui" | "provider_webhook" | "sync_job" | "migration";
  result: "success" | "error" | "ignored";
  errorText?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const ctx = await getConnectionContextByInstance(params.instanceName);
    if (!ctx) return;

    await admin.from("whatsapp_audit_logs").insert({
      organization_id: ctx.organizationId,
      connection_id: ctx.connectionId,
      actor_user_id: params.actorUserId ?? null,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId,
      origin: params.origin,
      result: params.result,
      error_text: params.errorText ?? null,
      metadata: params.metadata ?? {},
    });
  } catch {}
}

/**
 * Resolve JID canônico a partir de @s.whatsapp.net / @lid / @g.us no banco,
 * garantindo que o mesmo contato nunca seja duplicado após restart.
 */
export async function resolveOrUpsertContactAndChat(
  ctx: ConnectionContext,
  params: {
    rawJid: string;
    altJid?: string | null;
    pushName?: string | null;
    verifiedName?: string | null;
    crmName?: string | null;
    avatarUrl?: string | null;
    isGroup?: boolean;
    fromMe?: boolean;
  }
): Promise<{ contactId: string; chatId: string; canonicalJid: string } | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  try {
    const candidates = [params.rawJid, params.altJid].filter(
      (v): v is string => typeof v === "string" && !isIgnoredNoiseJid(v)
    );
    if (candidates.length === 0) return null;

    // Prefer @s.whatsapp.net or @g.us as canonical over @lid when known
    const preferred =
      candidates.find((j) => j.endsWith("@s.whatsapp.net") || j.endsWith("@g.us")) ||
      candidates[0];

    const phoneCanonical = preferred.endsWith("@s.whatsapp.net")
      ? normalizeBrPhoneCanonical(preferred)
      : null;
    const brVariants = phoneCanonical ? buildBrPhoneVariants(phoneCanonical) : [];
    const jidLookupCandidates = Array.from(
      new Set([...candidates, ...buildJidCandidatesFromVariants(brVariants)])
    );
    const lidCandidate = candidates.find((j) => isLidJid(j)) || null;

    // Ordem estrita: 1) whatsapp_contact_identities, 2) whatsapp_contacts (canonical/lid), 3) phone_canonical (variantes BR)
    const [{ data: existingIdRows }, { data: existingContactRows }, { data: brMatchRows }] =
      await Promise.all([
        admin
          .from("whatsapp_contact_identities")
          .select("contact_id, raw_jid")
          .eq("connection_id", ctx.connectionId)
          .in("raw_jid", jidLookupCandidates),
        admin
          .from("whatsapp_contacts")
          .select("id, canonical_jid, crm_name, wa_push_name, avatar_url, whatsapp_lid, phone_canonical")
          .eq("connection_id", ctx.connectionId)
          .is("deleted_at", null)
          .in("canonical_jid", jidLookupCandidates),
        brVariants.length > 0
          ? admin
              .from("whatsapp_contacts")
              .select("id, canonical_jid, crm_name, wa_push_name, avatar_url, whatsapp_lid, phone_canonical")
              .eq("connection_id", ctx.connectionId)
              .is("deleted_at", null)
              .in("phone_canonical", brVariants)
          : Promise.resolve({ data: [] as any[] }),
      ]);

    const mergedContactRows = [...(existingContactRows || []), ...(brMatchRows || [])];
    const candidateContactIds = Array.from(
      new Set<string>([
        ...(existingIdRows || []).map((r: any) => r.contact_id).filter(Boolean),
        ...mergedContactRows.map((r: any) => r.id).filter(Boolean),
      ])
    );

    let contactId: string | undefined;
    if (candidateContactIds.length > 0) {
      // Prefer the contact whose canonical_jid matches preferred (@s.whatsapp.net / @g.us)
      const preferredRow = mergedContactRows.find(
        (c: any) => c.canonical_jid === preferred
      );
      contactId = preferredRow?.id || candidateContactIds[0];

      // Merge any duplicate secondary contacts (e.g. orphan @lid contact now linked to @s.whatsapp.net)
      const duplicateIds = candidateContactIds.filter((id) => id !== contactId);
      if (duplicateIds.length > 0 && contactId) {
        const { data: primaryChat } = await admin
          .from("whatsapp_chats")
          .select("id, archived, read_at")
          .eq("connection_id", ctx.connectionId)
          .eq("contact_id", contactId)
          .maybeSingle();

        for (const dupId of duplicateIds) {
          const dupContact = mergedContactRows.find((c: any) => c.id === dupId);
          // Preserve crm_name / wa_push_name / avatar_url from duplicate if primary lacks them
          const primaryContact = mergedContactRows.find((c: any) => c.id === contactId);
          const mergePatch: Record<string, any> = {};
          if (!primaryContact?.crm_name && dupContact?.crm_name) {
            mergePatch.crm_name = dupContact.crm_name;
          }
          if (!primaryContact?.wa_push_name && dupContact?.wa_push_name) {
            mergePatch.wa_push_name = dupContact.wa_push_name;
          }
          if (!primaryContact?.avatar_url && dupContact?.avatar_url) {
            mergePatch.avatar_url = dupContact.avatar_url;
          }
          if (Object.keys(mergePatch).length > 0) {
            await admin
              .from("whatsapp_contacts")
              .update(mergePatch)
              .eq("id", contactId);
          }

          await admin
            .from("whatsapp_contact_identities")
            .update({ contact_id: contactId })
            .eq("connection_id", ctx.connectionId)
            .eq("contact_id", dupId);

          const { data: dupChat } = await admin
            .from("whatsapp_chats")
            .select("id, archived, read_at")
            .eq("connection_id", ctx.connectionId)
            .eq("contact_id", dupId)
            .maybeSingle();

          if (dupChat?.id) {
            if (primaryChat?.id) {
              // Move messages from duplicate chat to primary chat (ignore external_id collisions)
              const { data: dupMsgs } = await admin
                .from("whatsapp_messages")
                .select("id, external_id")
                .eq("chat_id", dupChat.id);
              for (const dm of dupMsgs || []) {
                await admin
                  .from("whatsapp_messages")
                  .update({ chat_id: primaryChat.id })
                  .eq("id", dm.id);
              }
              await admin.from("whatsapp_chats").delete().eq("id", dupChat.id);
            } else {
              await admin
                .from("whatsapp_chats")
                .update({ contact_id: contactId, chat_jid: preferred })
                .eq("id", dupChat.id);
            }
          }

          await admin.from("whatsapp_contacts").delete().eq("id", dupId);
        }
      }
    }

    if (!contactId) {
      const { data: upsertedContact, error: cErr } = await admin
        .from("whatsapp_contacts")
        .upsert(
          {
            organization_id: ctx.organizationId,
            connection_id: ctx.connectionId,
            canonical_jid: preferred,
            phone_e164: extractPhoneFromJid(preferred),
            phone_canonical: phoneCanonical,
            whatsapp_jid: preferred.endsWith("@s.whatsapp.net") ? preferred : null,
            whatsapp_lid: lidCandidate,
            verified_name: params.verifiedName || null,
            wa_push_name: !params.fromMe ? params.pushName || null : null,
            crm_name: params.crmName || null,
            avatar_url: params.avatarUrl || null,
            avatar_status: params.avatarUrl ? "ok" : "none",
            is_group: Boolean(params.isGroup || preferred.endsWith("@g.us")),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "connection_id,canonical_jid" }
        )
        .select("id")
        .single();

      if (cErr || !upsertedContact?.id) return null;
      contactId = upsertedContact.id;
    } else {
      const updateFields: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (preferred.endsWith("@s.whatsapp.net")) {
        updateFields.canonical_jid = preferred;
        updateFields.phone_e164 = extractPhoneFromJid(preferred);
        updateFields.whatsapp_jid = preferred;
        if (phoneCanonical) updateFields.phone_canonical = phoneCanonical;
      }
      if (lidCandidate) {
        updateFields.whatsapp_lid = lidCandidate;
      }
      if (params.verifiedName && !/^\d+$/.test(params.verifiedName.trim())) {
        updateFields.verified_name = params.verifiedName.trim();
      }
      // Regra estrita: jamais sobrescrever push_name quando fromMe === true
      if (!params.fromMe && params.pushName && !/^\d+$/.test(params.pushName.trim())) {
        updateFields.wa_push_name = params.pushName.trim();
      }
      if (params.avatarUrl) {
        updateFields.avatar_url = params.avatarUrl;
      }
      // Nunca sobrescreve crm_name com pushName; só define crm_name se passado explicitamente
      if (params.crmName) {
        updateFields.crm_name = params.crmName.trim();
      }

      if (Object.keys(updateFields).length > 1) {
        await admin
          .from("whatsapp_contacts")
          .update(updateFields)
          .eq("id", contactId)
          .eq("organization_id", ctx.organizationId);
      }
    }

    if (!contactId) return null;

    // Bind all known raw JIDs (@lid + @s.whatsapp.net) to this contact_id
    for (const jid of candidates) {
      await admin.from("whatsapp_contact_identities").upsert(
        {
          organization_id: ctx.organizationId,
          connection_id: ctx.connectionId,
          contact_id: contactId,
          raw_jid: jid,
          kind: detectJidKind(jid),
        },
        { onConflict: "connection_id,raw_jid" }
      );
    }

    // Ensure 1 chat per (connection_id, contact_id)
    const { data: chatRow, error: chatErr } = await admin
      .from("whatsapp_chats")
      .upsert(
        {
          organization_id: ctx.organizationId,
          connection_id: ctx.connectionId,
          contact_id: contactId,
          chat_jid: preferred,
          is_group: Boolean(params.isGroup || preferred.endsWith("@g.us")),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "connection_id,contact_id" }
      )
      .select("id, chat_jid")
      .single();

    if (chatErr || !chatRow?.id) return null;
    return {
      contactId,
      chatId: chatRow.id,
      canonicalJid: chatRow.chat_jid || preferred,
    };
  } catch {
    return null;
  }
}

export interface DeletedMessageRecord {
  externalId: string;
  sender: "me" | "client";
  deletedScope: "everyone" | "local" | "unknown";
  deletedAt: string;
  sentAtUnix: number;
}

export function mapDbDeletedScopeToUi(
  scope?: string | null
): "everyone" | "local" | "unknown" {
  if (scope === "everyone") return "everyone";
  if (scope === "local") return "local";
  return "unknown";
}

export async function getDeletedMessagesMapFromDb(
  instanceName: string,
  chatJid: string
): Promise<Map<string, DeletedMessageRecord>> {
  const result = new Map<string, DeletedMessageRecord>();
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return result;
    const admin = createSupabaseAdminClient();
    if (!admin) return result;

    const { data: chat } = await admin
      .from("whatsapp_chats")
      .select("id")
      .eq("connection_id", ctx.connectionId)
      .eq("chat_jid", chatJid)
      .maybeSingle();

    if (!chat?.id) return result;

    const { data: rows } = await admin
      .from("whatsapp_messages")
      .select("external_id, sender, deleted_scope, deleted_at, sent_at")
      .eq("chat_id", chat.id)
      .not("deleted_at", "is", null);

    for (const r of rows || []) {
      if (r.external_id && r.deleted_at) {
        const sentMs = r.sent_at ? new Date(r.sent_at).getTime() : 0;
        result.set(r.external_id, {
          externalId: r.external_id,
          sender: r.sender === "me" ? "me" : "client",
          deletedScope: mapDbDeletedScopeToUi(r.deleted_scope),
          deletedAt: r.deleted_at,
          sentAtUnix: sentMs ? Math.floor(sentMs / 1000) : 0,
        });
      }
    }
  } catch {}
  return result;
}

export async function getDeletedMessageExternalIds(
  instanceName: string,
  chatJid: string
): Promise<Set<string>> {
  const map = await getDeletedMessagesMapFromDb(instanceName, chatJid);
  return new Set(map.keys());
}

export async function persistIncomingOrSentMessage(
  instanceName: string,
  msg: WhatsAppMessage,
  rawPayload?: unknown
): Promise<{ ignoredBecauseDeleted: boolean }> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return { ignoredBecauseDeleted: false };
    const admin = createSupabaseAdminClient();
    if (!admin) return { ignoredBecauseDeleted: false };

    const resolved = await resolveOrUpsertContactAndChat(ctx, {
      rawJid: msg.chatId,
      isGroup: msg.chatId.endsWith("@g.us"),
    });
    if (!resolved) return { ignoredBecauseDeleted: false };

    // Check if message already exists & was soft-deleted (never resurrect!)
    const { data: existing } = await admin
      .from("whatsapp_messages")
      .select("id, deleted_at, status_rank")
      .eq("connection_id", ctx.connectionId)
      .eq("external_id", msg.id)
      .maybeSingle();

    if (existing?.deleted_at) {
      return { ignoredBecauseDeleted: true };
    }

    const nextRank = getStatusRank(msg.status);
    const finalRank = existing ? Math.max(existing.status_rank || 1, nextRank) : nextRank;
    const sentAtIso = msg._ts ? new Date(msg._ts * 1000).toISOString() : new Date().toISOString();

    await admin.from("whatsapp_messages").upsert(
      {
        organization_id: ctx.organizationId,
        connection_id: ctx.connectionId,
        chat_id: resolved.chatId,
        external_id: msg.id,
        sender: msg.sender,
        text: msg.text || "",
        media_type: msg.mediaType || null,
        file_name: msg.fileName || null,
        media_url: msg.mediaUrl || null,
        reply_to: msg.replyTo || null,
        contact_card: msg.contactCard || null,
        status: msg.status,
        status_rank: finalRank,
        error_text: msg.errorText || null,
        sent_at: sentAtIso,
        raw_payload: rawPayload ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "connection_id,external_id" }
    );

    await admin
      .from("whatsapp_chats")
      .update({
        last_message_at: sentAtIso,
        last_message_preview: msg.text || "",
        last_message_from_me: msg.sender === "me",
        last_message_status: msg.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", resolved.chatId)
      .eq("organization_id", ctx.organizationId);

    return { ignoredBecauseDeleted: false };
  } catch {
    return { ignoredBecauseDeleted: false };
  }
}

export async function softDeleteMessageInDb(
  instanceName: string,
  externalMessageId: string,
  scope: "everyone" | "local" | "provider",
  deletedBy?: string | null,
  fallbackMeta?: {
    chatJid: string;
    sender?: "me" | "client";
    sentAtUnix?: number;
  }
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const nowIso = new Date().toISOString();
    const { data: existing } = await admin
      .from("whatsapp_messages")
      .select("id, deleted_at, deleted_scope")
      .eq("connection_id", ctx.connectionId)
      .eq("external_id", externalMessageId)
      .maybeSingle();

    if (existing?.id) {
      // Idempotência: nunca sobrescrever deleted_at original nem rebaixar classificação mais forte
      if (existing.deleted_at) {
        const shouldUpgradeScope =
          existing.deleted_scope === "provider" &&
          (scope === "everyone" || scope === "local");
        if (!shouldUpgradeScope) return;

        await admin
          .from("whatsapp_messages")
          .update({
            deleted_scope: scope,
            deleted_by: deletedBy ?? null,
            updated_at: nowIso,
          })
          .eq("id", existing.id);
        return;
      }

      await admin
        .from("whatsapp_messages")
        .update({
          deleted_at: nowIso,
          deleted_by: deletedBy ?? null,
          deleted_scope: scope,
          updated_at: nowIso,
        })
        .eq("id", existing.id);
      return;
    }

    // Se a mensagem ainda não estava no banco, registra tombstone persistente quando houver chatJid
    if (fallbackMeta?.chatJid) {
      const resolved = await resolveOrUpsertContactAndChat(ctx, {
        rawJid: fallbackMeta.chatJid,
        isGroup: fallbackMeta.chatJid.endsWith("@g.us"),
      });
      if (!resolved) return;

      const sentAtIso = fallbackMeta.sentAtUnix
        ? new Date(fallbackMeta.sentAtUnix * 1000).toISOString()
        : nowIso;

      await admin.from("whatsapp_messages").upsert(
        {
          organization_id: ctx.organizationId,
          connection_id: ctx.connectionId,
          chat_id: resolved.chatId,
          external_id: externalMessageId,
          sender: fallbackMeta.sender || "client",
          text: "",
          status: "delivered",
          status_rank: 3,
          sent_at: sentAtIso,
          deleted_at: nowIso,
          deleted_by: deletedBy ?? null,
          deleted_scope: scope,
          updated_at: nowIso,
        },
        { onConflict: "connection_id,external_id" }
      );
    }
  } catch {}
}

export async function updateMessageStatusMonotonic(
  instanceName: string,
  externalMessageId: string,
  status: "pending" | "sent" | "delivered" | "read" | "failed"
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const { data: existing } = await admin
      .from("whatsapp_messages")
      .select("id, status_rank, status")
      .eq("connection_id", ctx.connectionId)
      .eq("external_id", externalMessageId)
      .maybeSingle();

    if (!existing) return;

    const nextRank = getStatusRank(status);
    if (status === "failed" && existing.status !== "read" && existing.status !== "delivered") {
      await admin
        .from("whatsapp_messages")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", existing.id);
      return;
    }

    if (nextRank >= (existing.status_rank ?? 0)) {
      await admin
        .from("whatsapp_messages")
        .update({
          status,
          status_rank: nextRank,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    }
  } catch {}
}

export async function persistLabelsToDb(
  instanceName: string,
  labels: WhatsAppLabel[]
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx || labels.length === 0) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const rows = labels.map((l) => ({
      organization_id: ctx.organizationId,
      connection_id: ctx.connectionId,
      external_label_id: l.id,
      name: l.name,
      color: l.color,
      predefined_id: l.predefinedId ?? null,
      deleted_at: null,
      updated_at: new Date().toISOString(),
    }));

    await admin
      .from("whatsapp_labels")
      .upsert(rows, { onConflict: "connection_id,external_label_id" });
  } catch {}
}

export async function syncConnectionStatusToDb(
  instanceName: string,
  status: "disconnected" | "connecting" | "connected",
  profile?: { name?: string; number?: string } | null
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin
      .from("whatsapp_connections")
      .update({
        status,
        ...(profile?.number ? { phone_number: profile.number } : {}),
        ...(profile?.name ? { profile_name: profile.name } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("instance_name", instanceName);
  } catch {}
}

export async function updateChatArchiveInDb(
  instanceName: string,
  chatJid: string,
  archived: boolean
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const resolved = await resolveOrUpsertContactAndChat(ctx, { rawJid: chatJid });
    if (!resolved) return;

    await admin
      .from("whatsapp_chats")
      .update({
        archived,
        updated_at: new Date().toISOString(),
      })
      .eq("id", resolved.chatId)
      .eq("organization_id", ctx.organizationId);
  } catch {}
}

export async function markChatReadInDb(
  instanceName: string,
  chatJid: string,
  readAtSec: number
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const resolved = await resolveOrUpsertContactAndChat(ctx, { rawJid: chatJid });
    if (!resolved) return;

    await admin
      .from("whatsapp_chats")
      .update({
        unread_count: 0,
        read_at: new Date(readAtSec * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", resolved.chatId)
      .eq("organization_id", ctx.organizationId);
  } catch {}
}

export async function loadPersistedChatStatesFromDb(instanceName: string): Promise<{
  archivedMap: Record<string, boolean>;
  deletedMap: Record<string, boolean>;
  readAtMap: Record<string, number>;
  contactsMap: Record<string, { name?: string; crmName?: string; pushName?: string; avatar?: string }>;
  lidToPhone: Record<string, string>;
  crmDirectoryByPhone: Record<string, string>;
}> {
  const out = {
    archivedMap: {} as Record<string, boolean>,
    deletedMap: {} as Record<string, boolean>,
    readAtMap: {} as Record<string, number>,
    contactsMap: {} as Record<string, { name?: string; crmName?: string; pushName?: string; avatar?: string }>,
    lidToPhone: {} as Record<string, string>,
    crmDirectoryByPhone: {} as Record<string, string>,
  };
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return out;
    const admin = createSupabaseAdminClient();
    if (!admin) return out;

    const [chatsRes, deletedChatsRes, contactsRes, idsRes, clientsRes, leadsRes] = await Promise.all([
      admin
        .from("whatsapp_chats")
        .select("chat_jid, archived, read_at, deleted_at")
        .eq("connection_id", ctx.connectionId)
        .order("last_message_at", { ascending: false })
        .limit(2000),
      admin
        .from("whatsapp_chats")
        .select("chat_jid")
        .eq("connection_id", ctx.connectionId)
        .not("deleted_at", "is", null)
        .limit(5000),
      admin
        .from("whatsapp_contacts")
        .select("id, canonical_jid, crm_name, wa_push_name, avatar_url")
        .eq("connection_id", ctx.connectionId)
        .limit(3000),
      admin
        .from("whatsapp_contact_identities")
        .select("contact_id, raw_jid")
        .eq("connection_id", ctx.connectionId)
        .limit(3000),
      admin
        .from("clients")
        .select("name, contact_name, phone")
        .eq("organization_id", ctx.organizationId),
      admin
        .from("leads")
        .select("client_name, phone, whatsapp_chat_jid")
        .eq("organization_id", ctx.organizationId),
    ]);

    const normPhoneSuffix = (raw?: string | null) => {
      const digits = (raw || "").replace(/\D/g, "");
      if (digits.length < 8) return "";
      return digits.slice(-8);
    };

    for (const cl of clientsRes.data || []) {
      const key = normPhoneSuffix(cl.phone);
      const label = (cl.name || cl.contact_name || "").trim();
      if (key && label && !out.crmDirectoryByPhone[key]) {
        out.crmDirectoryByPhone[key] = label;
      }
    }
    for (const ld of leadsRes.data || []) {
      const key = normPhoneSuffix(ld.phone || ld.whatsapp_chat_jid?.split("@")[0]);
      const label = (ld.client_name || "").trim();
      if (key && label && !out.crmDirectoryByPhone[key]) {
        out.crmDirectoryByPhone[key] = label;
      }
    }

    const canonicalByContactId = new Map<string, string>();
    for (const c of contactsRes.data || []) {
      canonicalByContactId.set(c.id, c.canonical_jid);
      const crmName = c.crm_name?.trim() || undefined;
      const pushName = c.wa_push_name?.trim() || undefined;
      const bestName = crmName || pushName || undefined;
      if (bestName || c.avatar_url) {
        out.contactsMap[c.canonical_jid] = {
          name: bestName,
          crmName,
          pushName,
          avatar: c.avatar_url || undefined,
        };
      }
    }

    for (const idRow of idsRes.data || []) {
      const canonical = canonicalByContactId.get(idRow.contact_id);
      if (canonical && idRow.raw_jid.endsWith("@lid") && canonical.endsWith("@s.whatsapp.net")) {
        out.lidToPhone[idRow.raw_jid] = canonical;
      }
    }

    for (const ch of chatsRes.data || []) {
      out.archivedMap[ch.chat_jid] = Boolean(ch.archived);
      if (ch.deleted_at) {
        out.deletedMap[ch.chat_jid] = true;
      }
      if (ch.read_at) {
        out.readAtMap[ch.chat_jid] = Math.floor(new Date(ch.read_at).getTime() / 1000);
      }
    }
    for (const dch of deletedChatsRes.data || []) {
      if (dch.chat_jid) {
        out.deletedMap[dch.chat_jid] = true;
      }
    }
  } catch {}
  return out;
}

export async function updateContactCrmNameInDb(
  instanceName: string,
  chatJid: string,
  crmName: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return { ok: false, error: "Conexão não encontrada no Supabase" };
    const admin = createSupabaseAdminClient();
    if (!admin) return { ok: false, error: "Service role indisponível" };

    const resolved = await resolveOrUpsertContactAndChat(ctx, {
      rawJid: chatJid,
      crmName: crmName.trim(),
    });
    if (!resolved) return { ok: false, error: "Não foi possível salvar nome do contato" };

    await admin
      .from("whatsapp_contacts")
      .update({
        crm_name: crmName.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", resolved.contactId)
      .eq("organization_id", ctx.organizationId);

    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao atualizar nome" };
  }
}

export async function createPendingOutboundMessageInDb(
  instanceName: string,
  params: {
    chatJid: string;
    clientTempId: string;
    text: string;
    mediaType?: string | null;
    fileName?: string | null;
    mimeType?: string | null;
    replyTo?: any;
  }
): Promise<{ chatId?: string; messageId?: string } | null> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return null;
    const admin = createSupabaseAdminClient();
    if (!admin) return null;

    const resolved = await resolveOrUpsertContactAndChat(ctx, {
      rawJid: params.chatJid,
    });
    if (!resolved) return null;

    const nowTs = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowTs * 1000).toISOString();

    const { data, error } = await admin
      .from("whatsapp_messages")
      .upsert(
        {
          organization_id: ctx.organizationId,
          connection_id: ctx.connectionId,
          chat_id: resolved.chatId,
          external_id: params.clientTempId,
          client_temp_id: params.clientTempId,
          sender: "me",
          text: params.text || "",
          media_type: params.mediaType || null,
          media_mime_type: params.mimeType || null,
          file_name: params.fileName || null,
          reply_to: params.replyTo || null,
          status: "pending",
          status_rank: 0,
          sent_at: nowIso,
          message_timestamp: nowTs,
          message_kind: "message",
          updated_at: nowIso,
        },
        { onConflict: "connection_id,client_temp_id" }
      )
      .select("id")
      .single();

    if (error) return null;
    return { chatId: resolved.chatId, messageId: data?.id };
  } catch {
    return null;
  }
}

export async function finalizePendingOutboundMessageInDb(
  instanceName: string,
  params: {
    clientTempId: string;
    externalId?: string;
    status: "sent" | "failed";
    errorText?: string;
    mediaUrl?: string | null;
  }
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const patch: Record<string, any> = {
      status: params.status,
      status_rank: params.status === "failed" ? 0 : 1,
      updated_at: new Date().toISOString(),
    };
    if (params.externalId) patch.external_id = params.externalId;
    if (params.errorText) patch.error_text = params.errorText;
    if (params.mediaUrl) patch.media_url = params.mediaUrl;

    await admin
      .from("whatsapp_messages")
      .update(patch)
      .eq("connection_id", ctx.connectionId)
      .eq("client_temp_id", params.clientTempId);
  } catch {}
}

export async function applyReactionToMessageInDb(
  instanceName: string,
  params: { targetExternalId: string; senderKey: string; emoji: string }
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const { data: msg } = await admin
      .from("whatsapp_messages")
      .select("id, reactions")
      .eq("connection_id", ctx.connectionId)
      .eq("external_id", params.targetExternalId)
      .maybeSingle();

    if (!msg?.id) return;
    const nextReactions: Record<string, string> = { ...(msg.reactions || {}) };
    if (!params.emoji) {
      delete nextReactions[params.senderKey];
    } else {
      nextReactions[params.senderKey] = params.emoji;
    }

    await admin
      .from("whatsapp_messages")
      .update({
        reactions: nextReactions,
        updated_at: new Date().toISOString(),
      })
      .eq("id", msg.id);
  } catch {}
}

export async function applyMessageEditInDb(
  instanceName: string,
  params: { externalId: string; newText: string }
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    await admin
      .from("whatsapp_messages")
      .update({
        text: params.newText,
        is_edited: true,
        updated_at: new Date().toISOString(),
      })
      .eq("connection_id", ctx.connectionId)
      .eq("external_id", params.externalId);
  } catch {}
}

export async function updateConnectionLastTimestampInDb(
  instanceName: string,
  tsSeconds: number
): Promise<void> {
  try {
    if (!tsSeconds || tsSeconds <= 0) return;
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const { data: conn } = await admin
      .from("whatsapp_connections")
      .select("last_message_timestamp")
      .eq("id", ctx.connectionId)
      .maybeSingle();

    const cur = Number(conn?.last_message_timestamp || 0);
    if (tsSeconds > cur) {
      await admin
        .from("whatsapp_connections")
        .update({ last_message_timestamp: tsSeconds })
        .eq("id", ctx.connectionId);
    }
  } catch {}
}

export async function getConnectionLastTimestampFromDb(
  instanceName: string
): Promise<number> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return 0;
    const admin = createSupabaseAdminClient();
    if (!admin) return 0;

    const { data } = await admin
      .from("whatsapp_connections")
      .select("last_message_timestamp")
      .eq("id", ctx.connectionId)
      .maybeSingle();
    return Number(data?.last_message_timestamp || 0);
  } catch {
    return 0;
  }
}

export async function listMessagesByCursorFromDb(
  instanceName: string,
  params: { chatJid: string; beforeTs?: number; limit?: number }
): Promise<{ messages: WhatsAppMessage[]; hasMore: boolean }> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return { messages: [], hasMore: false };
    const admin = createSupabaseAdminClient();
    if (!admin) return { messages: [], hasMore: false };

    const { data: chat } = await admin
      .from("whatsapp_chats")
      .select("id")
      .eq("connection_id", ctx.connectionId)
      .eq("chat_jid", params.chatJid)
      .is("deleted_at", null)
      .maybeSingle();

    if (!chat?.id) return { messages: [], hasMore: false };

    const limit = Math.min(100, Math.max(10, params.limit || 40));
    let query = admin
      .from("whatsapp_messages")
      .select("*")
      .eq("chat_id", chat.id)
      .is("deleted_at", null)
      .order("message_timestamp", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit + 1);

    if (params.beforeTs && params.beforeTs > 0) {
      query = query.lt("message_timestamp", params.beforeTs);
    }

    const { data, error } = await query;
    if (error || !data) return { messages: [], hasMore: false };

    const hasMore = data.length > limit;
    const slice = data.slice(0, limit).reverse();

    const mapped: WhatsAppMessage[] = slice.map((m: any) => {
      const ts = Number(m.message_timestamp || 0) || Math.floor(new Date(m.sent_at).getTime() / 1000);
      const d = new Date(ts * 1000);
      return {
        id: m.external_id,
        chatId: params.chatJid,
        sender: m.sender === "me" ? "me" : "client",
        text: m.text || "",
        mediaType: m.media_type || null,
        mediaUrl: m.media_url || undefined,
        fileName: m.file_name || null,
        replyTo: m.reply_to || undefined,
        contactCard: m.contact_card || undefined,
        timestamp: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
        _ts: ts,
        status: m.status || "sent",
        errorText: m.error_text || undefined,
        messageKind:
          m.message_kind === "internal_note" || m.message_kind === "system"
            ? m.message_kind
            : "whatsapp",
        isInternalNote: m.message_kind === "internal_note",
      };
    });

    return { messages: mapped, hasMore };
  } catch {
    return { messages: [], hasMore: false };
  }
}

export async function saveInternalNoteInDb(
  instanceName: string,
  params: { chatJid: string; text: string }
): Promise<WhatsAppMessage | null> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return null;
    const admin = createSupabaseAdminClient();
    if (!admin) return null;

    const resolved = await resolveOrUpsertContactAndChat(ctx, { rawJid: params.chatJid });
    if (!resolved) return null;

    const nowTs = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowTs * 1000).toISOString();
    const noteId = `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const { error } = await admin.from("whatsapp_messages").insert({
      organization_id: ctx.organizationId,
      connection_id: ctx.connectionId,
      chat_id: resolved.chatId,
      external_id: noteId,
      client_temp_id: noteId,
      sender: "me",
      text: params.text.trim(),
      status: "sent",
      status_rank: 1,
      sent_at: nowIso,
      message_timestamp: nowTs,
      message_kind: "internal_note",
      updated_at: nowIso,
    });

    if (error) return null;

    const d = new Date(nowTs * 1000);
    return {
      id: noteId,
      chatId: params.chatJid,
      sender: "me",
      text: params.text.trim(),
      timestamp: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
      _ts: nowTs,
      status: "sent",
      messageKind: "internal_note",
      isInternalNote: true,
    };
  } catch {
    return null;
  }
}

export async function saveSystemEventInDb(
  instanceName: string,
  params: { chatJid: string; text: string }
): Promise<WhatsAppMessage | null> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return null;
    const admin = createSupabaseAdminClient();
    if (!admin) return null;

    const resolved = await resolveOrUpsertContactAndChat(ctx, { rawJid: params.chatJid });
    if (!resolved) return null;

    const nowTs = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowTs * 1000).toISOString();
    const sysId = `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const { error } = await admin.from("whatsapp_messages").insert({
      organization_id: ctx.organizationId,
      connection_id: ctx.connectionId,
      chat_id: resolved.chatId,
      external_id: sysId,
      client_temp_id: sysId,
      sender: "me",
      text: params.text.trim(),
      status: "sent",
      status_rank: 1,
      sent_at: nowIso,
      message_timestamp: nowTs,
      message_kind: "system",
      updated_at: nowIso,
    });

    if (error) return null;

    const d = new Date(nowTs * 1000);
    return {
      id: sysId,
      chatId: params.chatJid,
      sender: "me",
      text: params.text.trim(),
      timestamp: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
      _ts: nowTs,
      status: "sent",
      messageKind: "system",
    };
  } catch {
    return null;
  }
}

export async function searchConversationsAndMessagesInDb(
  instanceName: string,
  queryText: string
): Promise<{ chatJids: string[]; snippets: Record<string, string> }> {
  try {
    const q = queryText.trim();
    if (!q) return { chatJids: [], snippets: {} };
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx) return { chatJids: [], snippets: {} };
    const admin = createSupabaseAdminClient();
    if (!admin) return { chatJids: [], snippets: {} };

    const digits = q.replace(/\D/g, "");
    const likePattern = `%${q}%`;

    const [contactsRes, msgsRes] = await Promise.all([
      admin
        .from("whatsapp_contacts")
        .select("canonical_jid")
        .eq("connection_id", ctx.connectionId)
        .is("deleted_at", null)
        .or(
          digits.length >= 3
            ? `crm_name.ilike.${likePattern},wa_push_name.ilike.${likePattern},phone_canonical.ilike.%${digits}%`
            : `crm_name.ilike.${likePattern},wa_push_name.ilike.${likePattern}`
        )
        .limit(30),
      admin
        .from("whatsapp_messages")
        .select("chat_id, text, whatsapp_chats!inner(chat_jid)")
        .eq("connection_id", ctx.connectionId)
        .is("deleted_at", null)
        .ilike("text", likePattern)
        .order("message_timestamp", { ascending: false })
        .limit(40),
    ]);

    const chatSet = new Set<string>();
    const snippets: Record<string, string> = {};

    for (const c of contactsRes.data || []) {
      if (c.canonical_jid) chatSet.add(c.canonical_jid);
    }
    for (const m of (msgsRes.data || []) as any[]) {
      const jid = m?.whatsapp_chats?.chat_jid;
      if (jid) {
        chatSet.add(jid);
        if (!snippets[jid] && m.text) snippets[jid] = String(m.text).slice(0, 120);
      }
    }

    return { chatJids: Array.from(chatSet), snippets };
  } catch {
    return { chatJids: [], snippets: {} };
  }
}

export async function bulkChatActionInDb(
  instanceName: string,
  params: {
    chatJids: string[];
    action: string;
    payload?: Record<string, any>;
  }
): Promise<void> {
  try {
    const ctx = await getConnectionContextByInstance(instanceName);
    if (!ctx || params.chatJids.length === 0) return;
    const admin = createSupabaseAdminClient();
    if (!admin) return;

    const nowIso = new Date().toISOString();
    if (params.action === "block" || params.action === "unblock") {
      const isBlocked = params.action === "block";
      await admin
        .from("whatsapp_chats")
        .update({ is_blocked: isBlocked, updated_at: nowIso })
        .eq("connection_id", ctx.connectionId)
        .in("chat_jid", params.chatJids);
      await admin
        .from("whatsapp_contacts")
        .update({ is_blocked: isBlocked, updated_at: nowIso })
        .eq("connection_id", ctx.connectionId)
        .in("canonical_jid", params.chatJids);
    } else if (params.action === "assignOwner" && params.payload?.ownerId !== undefined) {
      await admin
        .from("whatsapp_chats")
        .update({ owner_id: params.payload.ownerId || null, updated_at: nowIso })
        .eq("connection_id", ctx.connectionId)
        .in("chat_jid", params.chatJids);
      const ownerLabel = String(params.payload.ownerName || params.payload.ownerId || "").trim();
      const eventText = ownerLabel
        ? `Responsável alterado para ${ownerLabel}`
        : "Responsável removido da conversa";
      await Promise.allSettled(
        params.chatJids.map((chatJid) =>
          saveSystemEventInDb(instanceName, { chatJid, text: eventText })
        )
      );
    } else if (params.action === "delete") {
      await admin
        .from("whatsapp_chats")
        .update({ deleted_at: nowIso, updated_at: nowIso })
        .eq("connection_id", ctx.connectionId)
        .in("chat_jid", params.chatJids);
    }
  } catch {}
}
