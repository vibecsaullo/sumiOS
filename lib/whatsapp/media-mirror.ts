import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MEDIA_BUCKET = "whatsapp-media";

function guessExtFromMime(mime?: string | null, fallbackType?: string | null): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("ogg") || m.includes("opus")) return "ogg";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("mp4") || m.includes("m4a")) return fallbackType === "audio" ? "m4a" : "mp4";
  if (m.includes("webm")) return "webm";
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
  if (m.includes("pdf")) return "pdf";
  if (fallbackType === "image") return "jpg";
  if (fallbackType === "audio" || fallbackType === "audio_ptt") return "ogg";
  if (fallbackType === "video") return "mp4";
  return "bin";
}

export async function mirrorWhatsAppMediaToStorage(params: {
  organizationId: string;
  connectionId: string;
  instanceName: string;
  externalMessageId: string;
  mediaType?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  base64Override?: string | null;
  rawMessagePayload?: any;
}): Promise<{ publicUrl: string; size: number; mimeType: string } | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;

    let base64Data = params.base64Override || "";
    let resolvedMime = params.mimeType || "application/octet-stream";

    if (!base64Data) {
      const evoUrl = (process.env.EVOLUTION_API_URL || "http://localhost:8080").replace(/\/+$/, "");
      const evoKey = process.env.EVOLUTION_API_KEY || "";
      const res = await fetch(
        `${evoUrl}/chat/getBase64FromMediaMessage/${encodeURIComponent(params.instanceName)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: evoKey,
          },
          body: JSON.stringify({
            message: params.rawMessagePayload || { key: { id: params.externalMessageId } },
            convertToMp4: false,
          }),
        }
      );
      if (!res.ok) return null;
      const json = await res.json();
      base64Data = json?.base64 || json?.data?.base64 || "";
      if (json?.mimetype || json?.data?.mimetype) {
        resolvedMime = json?.mimetype || json?.data?.mimetype;
      }
    }

    if (!base64Data) return null;
    const pureB64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
    const buffer = Buffer.from(pureB64, "base64");
    if (buffer.length === 0) return null;

    // Garantir bucket
    const { data: buckets } = await admin.storage.listBuckets();
    if (!buckets?.some((b) => b.name === MEDIA_BUCKET)) {
      await admin.storage.createBucket(MEDIA_BUCKET, { public: true }).catch(() => {});
    }

    const ext = guessExtFromMime(resolvedMime, params.mediaType);
    const safeMsgId = params.externalMessageId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const objectPath = `${params.organizationId}/${params.connectionId}/${safeMsgId}.${ext}`;

    const { error: upErr } = await admin.storage
      .from(MEDIA_BUCKET)
      .upload(objectPath, buffer, {
        contentType: resolvedMime,
        upsert: true,
      });

    if (upErr) return null;

    const { data: urlData } = admin.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
    const publicUrl = urlData?.publicUrl;
    if (!publicUrl) return null;

    await admin
      .from("whatsapp_messages")
      .update({
        media_url: publicUrl,
        media_mime_type: resolvedMime,
        media_size: buffer.length,
        updated_at: new Date().toISOString(),
      })
      .eq("connection_id", params.connectionId)
      .eq("external_id", params.externalMessageId);

    return { publicUrl, size: buffer.length, mimeType: resolvedMime };
  } catch {
    return null;
  }
}

const AVATAR_TTL_MS = 48 * 60 * 60 * 1000; // 48 horas

export async function mirrorAvatarToStorageWithTtl(params: {
  organizationId: string;
  connectionId: string;
  contactId: string;
  instanceName: string;
  jid: string;
  force?: boolean;
}): Promise<{ avatarUrl: string | null; status: "ok" | "private" | "none" }> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return { avatarUrl: null, status: "none" };

    const { data: contact } = await admin
      .from("whatsapp_contacts")
      .select("avatar_url, avatar_status, avatar_checked_at")
      .eq("id", params.contactId)
      .maybeSingle();

    if (!params.force && contact?.avatar_checked_at) {
      const age = Date.now() - new Date(contact.avatar_checked_at).getTime();
      if (age < AVATAR_TTL_MS) {
        return {
          avatarUrl: contact.avatar_url || null,
          status: (contact.avatar_status as "ok" | "private" | "none") || "none",
        };
      }
    }

    const evoUrl = (process.env.EVOLUTION_API_URL || "http://localhost:8080").replace(/\/+$/, "");
    const evoKey = process.env.EVOLUTION_API_KEY || "";
    const picRes = await fetch(
      `${evoUrl}/chat/fetchProfilePictureUrl/${encodeURIComponent(params.instanceName)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: evoKey },
        body: JSON.stringify({ number: params.jid }),
      }
    );

    const nowIso = new Date().toISOString();
    if (!picRes.ok) {
      await admin
        .from("whatsapp_contacts")
        .update({ avatar_status: "private", avatar_checked_at: nowIso })
        .eq("id", params.contactId);
      return { avatarUrl: null, status: "private" };
    }

    const picJson = await picRes.json();
    const rawUrl = picJson?.profilePictureUrl || picJson?.url || "";
    if (!rawUrl) {
      await admin
        .from("whatsapp_contacts")
        .update({ avatar_status: "private", avatar_checked_at: nowIso })
        .eq("id", params.contactId);
      return { avatarUrl: null, status: "private" };
    }

    const imgRes = await fetch(rawUrl);
    if (!imgRes.ok) {
      await admin
        .from("whatsapp_contacts")
        .update({ avatar_status: "private", avatar_checked_at: nowIso })
        .eq("id", params.contactId);
      return { avatarUrl: null, status: "private" };
    }

    const arrayBuf = await imgRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0) {
      return { avatarUrl: contact?.avatar_url || null, status: "none" };
    }

    const { data: buckets } = await admin.storage.listBuckets();
    if (!buckets?.some((b) => b.name === MEDIA_BUCKET)) {
      await admin.storage.createBucket(MEDIA_BUCKET, { public: true }).catch(() => {});
    }

    const objectPath = `avatars/${params.organizationId}/${params.contactId}.jpg`;
    const { error: upErr } = await admin.storage
      .from(MEDIA_BUCKET)
      .upload(objectPath, buffer, { contentType: "image/jpeg", upsert: true });

    if (upErr) {
      return { avatarUrl: rawUrl, status: "ok" };
    }

    const { data: urlData } = admin.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
    const permanentUrl = urlData?.publicUrl || rawUrl;

    await admin
      .from("whatsapp_contacts")
      .update({
        avatar_url: permanentUrl,
        avatar_status: "ok",
        avatar_checked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", params.contactId);

    return { avatarUrl: permanentUrl, status: "ok" };
  } catch {
    return { avatarUrl: null, status: "none" };
  }
}
