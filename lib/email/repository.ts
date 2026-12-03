import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  BlockedSender,
  ConnectedAccount,
  EmailActionType,
  EmailLabel,
  EmailMessage,
  EmailSignature,
  EmailTemplate,
} from "./types";

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim().toLowerCase();
}

function extractDomain(email: string): string {
  const idx = email.indexOf("@");
  return idx >= 0 ? email.slice(idx + 1).toLowerCase() : "";
}

export async function ensureEmailAccountInDb(
  userId: string,
  account: ConnectedAccount
): Promise<{ accountId: string; organizationId: string | null } | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;

    const normalizedEmail = account.email.trim().toLowerCase();
    const { data: existing } = await admin
      .from("email_accounts")
      .select("id, organization_id")
      .ilike("email_address", normalizedEmail)
      .is("deleted_at", null)
      .maybeSingle();

    if (existing?.id) {
      await admin
        .from("email_accounts")
        .update({
          access_token: account.tokens.accessToken,
          refresh_token: account.tokens.refreshToken,
          expires_at: account.tokens.expiresAt,
          display_name: account.name || null,
          avatar_url: account.avatar || null,
          is_active: account.active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);

      return {
        accountId: existing.id,
        organizationId: existing.organization_id || null,
      };
    }

    const { data: orgMember } = await admin
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();

    const organizationId = orgMember?.organization_id || null;

    const { data: inserted, error } = await admin
      .from("email_accounts")
      .insert({
        organization_id: organizationId,
        user_id: userId.match(/^[0-9a-f-]{36}$/i) ? userId : null,
        provider: account.provider,
        email_address: normalizedEmail,
        display_name: account.name || null,
        avatar_url: account.avatar || null,
        access_token: account.tokens.accessToken,
        refresh_token: account.tokens.refreshToken,
        expires_at: account.tokens.expiresAt,
        is_active: account.active,
      })
      .select("id, organization_id")
      .single();

    if (error || !inserted?.id) return null;
    return {
      accountId: inserted.id,
      organizationId: inserted.organization_id || null,
    };
  } catch {
    return null;
  }
}

export async function isSenderBlockedInDb(
  emailAccountId: string,
  fromHeader: string
): Promise<boolean> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return false;
    const addr = extractEmailAddress(fromHeader);
    const domain = extractDomain(addr);
    if (!addr) return false;

    const { data } = await admin
      .from("blocked_senders")
      .select("id, pattern, match_type")
      .eq("email_account_id", emailAccountId);

    for (const row of data || []) {
      const p = String(row.pattern || "").toLowerCase();
      if (row.match_type === "domain" && domain && p === domain) return true;
      if (row.match_type === "email" && p === addr) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function listBlockedSendersFromDb(
  emailAccountId: string
): Promise<BlockedSender[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];
    const { data } = await admin
      .from("blocked_senders")
      .select("id, pattern, match_type, created_at")
      .eq("email_account_id", emailAccountId)
      .order("created_at", { ascending: false });

    return (data || []).map((r: any) => ({
      id: r.id,
      pattern: r.pattern,
      matchType: r.match_type === "domain" ? "domain" : "email",
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function listLabelsFromDb(emailAccountId: string): Promise<EmailLabel[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];
    const { data } = await admin
      .from("email_labels")
      .select("id, external_label_id, name, color, label_type")
      .eq("email_account_id", emailAccountId)
      .is("deleted_at", null)
      .order("name", { ascending: true });

    return (data || []).map((r: any) => ({
      id: r.id,
      externalLabelId: r.external_label_id,
      name: r.name,
      color: r.color || "#6c63ff",
      type: r.label_type === "system" ? "system" : "user",
    }));
  } catch {
    return [];
  }
}

export async function upsertLabelsInDb(
  emailAccountId: string,
  organizationId: string | null,
  labels: EmailLabel[]
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin || labels.length === 0) return;

    const rows = labels.map((l) => ({
      organization_id: organizationId,
      email_account_id: emailAccountId,
      external_label_id: l.externalLabelId,
      name: l.name,
      color: l.color || "#6c63ff",
      label_type: l.type || "user",
      deleted_at: null,
      updated_at: new Date().toISOString(),
    }));

    await admin
      .from("email_labels")
      .upsert(rows, { onConflict: "email_account_id,external_label_id" });
  } catch {}
}

export async function softDeleteLabelInDb(
  emailAccountId: string,
  externalLabelId: string
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin
      .from("email_labels")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("email_account_id", emailAccountId)
      .eq("external_label_id", externalLabelId);
  } catch {}
}

export async function getThreadStateOverlayFromDb(
  emailAccountId: string
): Promise<
  Map<
    string,
    {
      isPinned: boolean;
      snoozedUntil: string | null;
      followUpIfNoReplyAt: string | null;
      ownerId: string | null;
      ownerName: string | null;
      leadId: string | null;
      labels: string[];
    }
  >
> {
  const result = new Map();
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return result;

    const { data: threads } = await admin
      .from("email_threads")
      .select(
        "id, external_thread_id, is_pinned, snoozed_until, follow_up_if_no_reply_at, owner_id, owner_name, lead_id"
      )
      .eq("email_account_id", emailAccountId)
      .is("deleted_at", null);

    const threadIds = (threads || []).map((t: any) => t.id);
    const labelMap = new Map<string, string[]>();

    if (threadIds.length > 0) {
      const { data: links } = await admin
        .from("email_thread_labels")
        .select("thread_id, email_labels(external_label_id)")
        .in("thread_id", threadIds);

      for (const link of (links || []) as any[]) {
        const ext = link?.email_labels?.external_label_id;
        if (!ext) continue;
        const arr = labelMap.get(link.thread_id) || [];
        arr.push(ext);
        labelMap.set(link.thread_id, arr);
      }
    }

    for (const t of (threads || []) as any[]) {
      result.set(t.external_thread_id, {
        isPinned: Boolean(t.is_pinned),
        snoozedUntil: t.snoozed_until || null,
        followUpIfNoReplyAt: t.follow_up_if_no_reply_at || null,
        ownerId: t.owner_id || null,
        ownerName: t.owner_name || null,
        leadId: t.lead_id || null,
        labels: labelMap.get(t.id) || [],
      });
    }
  } catch {}
  return result;
}

export async function applyThreadActionInDb(
  emailAccountId: string,
  organizationId: string | null,
  params: {
    externalThreadIds: string[];
    externalMessageIds?: string[];
    action: EmailActionType;
    payload?: Record<string, any>;
  }
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const nowIso = new Date().toISOString();

    for (const extThreadId of params.externalThreadIds) {
      await admin.from("email_threads").upsert(
        {
          organization_id: organizationId,
          email_account_id: emailAccountId,
          external_thread_id: extThreadId,
          updated_at: nowIso,
        },
        { onConflict: "email_account_id,external_thread_id" }
      );
    }

    const threadQuery = admin
      .from("email_threads")
      .select("id, external_thread_id, folder, previous_folder")
      .eq("email_account_id", emailAccountId)
      .in("external_thread_id", params.externalThreadIds);

    const { data: threads } = await threadQuery;
    const dbThreadIds = (threads || []).map((t: any) => t.id);

    switch (params.action) {
      case "pin":
      case "unpin":
        await admin
          .from("email_threads")
          .update({ is_pinned: params.action === "pin", updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "snooze":
        await admin
          .from("email_threads")
          .update({
            snoozed_until: params.payload?.snoozedUntil || null,
            folder: "archived",
            updated_at: nowIso,
          })
          .in("id", dbThreadIds);
        break;

      case "unsnooze":
        await admin
          .from("email_threads")
          .update({
            snoozed_until: null,
            folder: "inbox",
            updated_at: nowIso,
          })
          .in("id", dbThreadIds);
        break;

      case "archive":
        await admin
          .from("email_threads")
          .update({ folder: "archived", updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "unarchive":
      case "notSpam":
        await admin
          .from("email_threads")
          .update({ folder: "inbox", updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "spam":
        await admin
          .from("email_threads")
          .update({ folder: "spam", updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "trash":
        for (const t of (threads || []) as any[]) {
          await admin
            .from("email_threads")
            .update({
              previous_folder: t.folder !== "trash" ? t.folder : t.previous_folder || "inbox",
              folder: "trash",
              updated_at: nowIso,
            })
            .eq("id", t.id);
        }
        break;

      case "restore":
        for (const t of (threads || []) as any[]) {
          await admin
            .from("email_threads")
            .update({
              folder: t.previous_folder && t.previous_folder !== "trash" ? t.previous_folder : "inbox",
              updated_at: nowIso,
            })
            .eq("id", t.id);
        }
        break;

      case "deleteForever":
        await admin
          .from("email_threads")
          .update({ deleted_at: nowIso, updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "markRead":
        await admin
          .from("email_threads")
          .update({ unread_count: 0, updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "markUnread":
        await admin
          .from("email_threads")
          .update({ unread_count: 1, updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "toggleStar":
        await admin
          .from("email_threads")
          .update({ is_starred: Boolean(params.payload?.starred), updated_at: nowIso })
          .in("id", dbThreadIds);
        break;

      case "applyLabel":
      case "removeLabel": {
        const extLabelId = String(params.payload?.labelId || "").trim();
        if (!extLabelId) break;
        const { data: lbl } = await admin
          .from("email_labels")
          .select("id")
          .eq("email_account_id", emailAccountId)
          .eq("external_label_id", extLabelId)
          .maybeSingle();

        if (!lbl?.id) break;
        if (params.action === "applyLabel") {
          const rows = dbThreadIds.map((tid) => ({ thread_id: tid, label_id: lbl.id }));
          await admin.from("email_thread_labels").upsert(rows, { onConflict: "thread_id,label_id" });
        } else {
          await admin
            .from("email_thread_labels")
            .delete()
            .in("thread_id", dbThreadIds)
            .eq("label_id", lbl.id);
        }
        break;
      }

      case "blockSender": {
        const sender = extractEmailAddress(String(params.payload?.sender || ""));
        if (!sender) break;
        const matchType = params.payload?.matchType === "domain" ? "domain" : "email";
        const pattern = matchType === "domain" ? extractDomain(sender) : sender;
        if (!pattern) break;

        await admin.from("blocked_senders").upsert(
          {
            organization_id: organizationId,
            email_account_id: emailAccountId,
            match_type: matchType,
            pattern,
          },
          { onConflict: "email_account_id,pattern" }
        );
        await admin
          .from("email_threads")
          .update({ folder: "spam", updated_at: nowIso })
          .in("id", dbThreadIds);
        break;
      }

      case "unblockSender": {
        const pattern = String(params.payload?.pattern || "").trim().toLowerCase();
        if (!pattern) break;
        await admin
          .from("blocked_senders")
          .delete()
          .eq("email_account_id", emailAccountId)
          .ilike("pattern", pattern);
        break;
      }
    }
  } catch {}
}

export async function wakeDueSnoozedThreadsInDb(
  emailAccountId: string
): Promise<string[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];
    const nowIso = new Date().toISOString();

    const { data: due } = await admin
      .from("email_threads")
      .select("id, external_thread_id")
      .eq("email_account_id", emailAccountId)
      .is("deleted_at", null)
      .not("snoozed_until", "is", null)
      .lte("snoozed_until", nowIso);

    if (!due || due.length === 0) return [];
    const ids = due.map((d: any) => d.id);
    await admin
      .from("email_threads")
      .update({
        snoozed_until: null,
        folder: "inbox",
        unread_count: 1,
        last_message_at: nowIso,
        updated_at: nowIso,
      })
      .in("id", ids);

    return due.map((d: any) => d.external_thread_id);
  } catch {
    return [];
  }
}

export async function applyThreadStatesToMessages(
  emailAccountId: string,
  messages: EmailMessage[]
): Promise<EmailMessage[]> {
  const overlay = await getThreadStateOverlayFromDb(emailAccountId);
  const blocked = await listBlockedSendersFromDb(emailAccountId);
  const blockedPatterns = new Set(blocked.map((b) => b.pattern.toLowerCase()));

  return messages.map((msg) => {
    const tKey = msg.threadId || msg.id;
    const state = overlay.get(tKey);
    const senderAddr = extractEmailAddress(msg.from || "");
    const senderDom = extractDomain(senderAddr);
    const isBlocked =
      (senderAddr && blockedPatterns.has(senderAddr)) ||
      (senderDom && blockedPatterns.has(senderDom));

    return {
      ...msg,
      folder: isBlocked && msg.folder === "inbox" ? "spam" : msg.folder,
      isPinned: state?.isPinned ?? msg.isPinned ?? false,
      snoozedUntil: state?.snoozedUntil ?? msg.snoozedUntil ?? null,
      followUpIfNoReplyAt: state?.followUpIfNoReplyAt ?? msg.followUpIfNoReplyAt ?? null,
      ownerId: state?.ownerId ?? msg.ownerId ?? null,
      ownerName: state?.ownerName ?? msg.ownerName ?? null,
      leadId: state?.leadId ?? msg.leadId ?? null,
      labels: state?.labels ?? msg.labels ?? [],
    };
  });
}

// ─── Bloco B: Rascunhos, Agendados, Templates & Assinaturas ─────────────────

export interface ScheduledEmailRecord {
  id: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  scheduledAt: string;
  scheduledStatus: string;
  threadId?: string;
  inReplyTo?: string;
  referencesHeader?: string;
  attachments?: { filename: string; mimeType: string; content: string }[];
}

export async function saveScheduledOrDraftEmailInDb(
  emailAccountId: string,
  organizationId: string | null,
  params: {
    id?: string;
    externalMessageId?: string;
    senderEmail: string;
    to: string;
    cc?: string;
    bcc?: string;
    subject: string;
    body: string;
    bodyHtml?: string;
    isDraft: boolean;
    scheduledAt?: string | null;
    threadExternalId?: string;
    inReplyTo?: string;
    referencesHeader?: string;
    attachments?: { filename: string; mimeType: string; content: string }[];
  }
): Promise<string | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const nowIso = new Date().toISOString();
    const extThreadId = params.threadExternalId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const { data: thread } = await admin
      .from("email_threads")
      .upsert(
        {
          organization_id: organizationId,
          email_account_id: emailAccountId,
          external_thread_id: extThreadId,
          subject: params.subject || "(Sem assunto)",
          snippet: (params.body || "").slice(0, 120),
          folder: params.isDraft ? "drafts" : "sent",
          last_message_direction: "out",
          updated_at: nowIso,
        },
        { onConflict: "email_account_id,external_thread_id" }
      )
      .select("id")
      .single();

    if (!thread?.id) return null;

    const payload: Record<string, any> = {
      organization_id: organizationId,
      email_account_id: emailAccountId,
      thread_id: thread.id,
      external_message_id: params.externalMessageId || null,
      sender_email: params.senderEmail,
      to_recipients: params.to ? [{ email: params.to }] : [],
      cc_recipients: params.cc ? [{ email: params.cc }] : [],
      bcc_recipients: params.bcc ? [{ email: params.bcc }] : [],
      subject: params.subject || "(Sem assunto)",
      snippet: (params.body || "").slice(0, 140),
      body_text: params.body || "",
      body_html: params.bodyHtml || null,
      in_reply_to: params.inReplyTo || null,
      references_header: params.referencesHeader || null,
      is_draft: params.isDraft,
      is_read: true,
      scheduled_at: params.scheduledAt || null,
      scheduled_status: params.scheduledAt ? "pending" : "none",
      sent_at: params.scheduledAt || nowIso,
      updated_at: nowIso,
    };

    if (params.id) {
      await admin.from("email_messages").update(payload).eq("id", params.id);
      return params.id;
    }

    const { data: inserted } = await admin
      .from("email_messages")
      .insert(payload)
      .select("id")
      .single();

    if (inserted?.id && params.attachments && params.attachments.length > 0) {
      await admin.from("email_attachments").insert(
        params.attachments.map((a) => ({
          organization_id: organizationId,
          message_id: inserted.id,
          filename: a.filename,
          mime_type: a.mimeType,
          size_bytes: Math.round((a.content.length * 3) / 4),
          storage_path: a.content,
        }))
      );
    }

    return inserted?.id || null;
  } catch {
    return null;
  }
}

export async function listDraftsFromDb(emailAccountId: string): Promise<EmailMessage[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];

    const { data } = await admin
      .from("email_messages")
      .select("id, external_message_id, sender_email, to_recipients, cc_recipients, bcc_recipients, subject, body_text, body_html, updated_at, email_threads(external_thread_id)")
      .eq("email_account_id", emailAccountId)
      .eq("is_draft", true)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(50);

    return (data || []).map((r: any) => ({
      id: r.id,
      threadId: r.email_threads?.external_thread_id || r.external_message_id || r.id,
      from: r.sender_email || "",
      to: (r.to_recipients || []).map((x: any) => x.email).join(", "),
      cc: (r.cc_recipients || []).map((x: any) => x.email).join(", "),
      bcc: (r.bcc_recipients || []).map((x: any) => x.email).join(", "),
      subject: r.subject || "(Sem assunto)",
      snippet: (r.body_text || "").slice(0, 120),
      body: r.body_text || "",
      bodyHtml: r.body_html || undefined,
      date: new Date(r.updated_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
      isRead: true,
      isDraft: true,
      bodyLoaded: true,
      folder: "drafts",
      provider: "google",
    }));
  } catch {
    return [];
  }
}

export async function deleteDraftOrScheduledInDb(id: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin
      .from("email_messages")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", id);
  } catch {}
}

export async function listScheduledEmailsFromDb(
  emailAccountId: string,
  onlyDue = false
): Promise<ScheduledEmailRecord[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];

    let query = admin
      .from("email_messages")
      .select("id, to_recipients, cc_recipients, bcc_recipients, subject, body_text, body_html, scheduled_at, scheduled_status, in_reply_to, references_header, email_threads(external_thread_id), email_attachments(filename, mime_type, storage_path)")
      .eq("email_account_id", emailAccountId)
      .eq("scheduled_status", "pending")
      .is("deleted_at", null)
      .not("scheduled_at", "is", null)
      .order("scheduled_at", { ascending: true });

    if (onlyDue) {
      query = query.lte("scheduled_at", new Date().toISOString());
    }

    const { data } = await query;
    return (data || []).map((r: any) => ({
      id: r.id,
      to: (r.to_recipients || []).map((x: any) => x.email).join(", "),
      cc: (r.cc_recipients || []).map((x: any) => x.email).join(", "),
      bcc: (r.bcc_recipients || []).map((x: any) => x.email).join(", "),
      subject: r.subject || "(Sem assunto)",
      body: r.body_text || "",
      bodyHtml: r.body_html || undefined,
      scheduledAt: r.scheduled_at,
      scheduledStatus: r.scheduled_status,
      threadId: r.email_threads?.external_thread_id || undefined,
      inReplyTo: r.in_reply_to || undefined,
      referencesHeader: r.references_header || undefined,
      attachments: (r.email_attachments || [])
        .filter((a: any) => a.storage_path)
        .map((a: any) => ({
          filename: a.filename,
          mimeType: a.mime_type,
          content: a.storage_path,
        })),
    }));
  } catch {
    return [];
  }
}

export async function updateScheduledEmailInDb(
  id: string,
  patch: {
    scheduledAt?: string | null;
    scheduledStatus?: "pending" | "processing" | "sent" | "cancelled" | "failed";
    isDraft?: boolean;
    subject?: string;
    body?: string;
  }
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const upd: Record<string, any> = { updated_at: new Date().toISOString() };
    if (patch.scheduledAt !== undefined) upd.scheduled_at = patch.scheduledAt;
    if (patch.scheduledStatus !== undefined) upd.scheduled_status = patch.scheduledStatus;
    if (patch.isDraft !== undefined) upd.is_draft = patch.isDraft;
    if (patch.subject !== undefined) upd.subject = patch.subject;
    if (patch.body !== undefined) {
      upd.body_text = patch.body;
      upd.snippet = patch.body.slice(0, 140);
    }
    await admin.from("email_messages").update(upd).eq("id", id);
  } catch {}
}

export async function listTemplatesFromDb(organizationId: string | null, userId: string): Promise<EmailTemplate[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];
    let query = admin
      .from("email_templates")
      .select("id, title, subject, body_html, body_text, category, variables")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (organizationId) {
      query = query.eq("organization_id", organizationId);
    } else if (userId.match(/^[0-9a-f-]{36}$/i)) {
      query = query.eq("user_id", userId);
    }

    const { data } = await query;
    return (data || []).map((r: any) => ({
      id: r.id,
      title: r.title,
      subject: r.subject || "",
      bodyHtml: r.body_html || "",
      bodyText: r.body_text || "",
      category: r.category || "Geral",
      variables: Array.isArray(r.variables) ? r.variables : [],
    }));
  } catch {
    return [];
  }
}

export async function upsertTemplateInDb(
  organizationId: string | null,
  userId: string,
  tpl: { id?: string; title: string; subject: string; bodyText: string; bodyHtml?: string; category?: string }
): Promise<EmailTemplate | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const nowIso = new Date().toISOString();
    const vars = Array.from(
      new Set(
        (`${tpl.subject} ${tpl.bodyText}`).match(/\{\{[^}]+\}\}/g) || []
      )
    );

    const payload: Record<string, any> = {
      organization_id: organizationId,
      user_id: userId.match(/^[0-9a-f-]{36}$/i) ? userId : null,
      title: tpl.title.trim(),
      subject: tpl.subject,
      body_text: tpl.bodyText,
      body_html: tpl.bodyHtml || "",
      category: tpl.category || "Geral",
      variables: vars,
      updated_at: nowIso,
    };

    if (tpl.id) {
      const { data } = await admin
        .from("email_templates")
        .update(payload)
        .eq("id", tpl.id)
        .select("id, title, subject, body_html, body_text, category, variables")
        .single();
      if (!data) return null;
      return {
        id: data.id,
        title: data.title,
        subject: data.subject,
        bodyHtml: data.body_html || "",
        bodyText: data.body_text || "",
        category: data.category || "Geral",
        variables: data.variables || [],
      };
    }

    const { data } = await admin
      .from("email_templates")
      .insert(payload)
      .select("id, title, subject, body_html, body_text, category, variables")
      .single();
    if (!data) return null;
    return {
      id: data.id,
      title: data.title,
      subject: data.subject,
      bodyHtml: data.body_html || "",
      bodyText: data.body_text || "",
      category: data.category || "Geral",
      variables: data.variables || [],
    };
  } catch {
    return null;
  }
}

export async function deleteTemplateInDb(id: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin
      .from("email_templates")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", id);
  } catch {}
}

export async function listSignaturesFromDb(emailAccountId: string): Promise<EmailSignature[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];
    const { data } = await admin
      .from("email_signatures")
      .select("id, email_account_id, name, html_content, auto_insert_new, auto_insert_reply, is_default")
      .eq("email_account_id", emailAccountId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    return (data || []).map((r: any) => ({
      id: r.id,
      emailAccountId: r.email_account_id,
      name: r.name,
      htmlContent: r.html_content || "",
      autoInsertNew: Boolean(r.auto_insert_new),
      autoInsertReply: Boolean(r.auto_insert_reply),
      isDefault: Boolean(r.is_default),
    }));
  } catch {
    return [];
  }
}

export async function upsertSignatureInDb(
  emailAccountId: string,
  organizationId: string | null,
  sig: {
    id?: string;
    name: string;
    htmlContent: string;
    autoInsertNew: boolean;
    autoInsertReply: boolean;
    isDefault?: boolean;
  }
): Promise<EmailSignature | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const nowIso = new Date().toISOString();

    const payload = {
      organization_id: organizationId,
      email_account_id: emailAccountId,
      name: sig.name.trim() || "Assinatura Padrão",
      html_content: sig.htmlContent,
      auto_insert_new: sig.autoInsertNew,
      auto_insert_reply: sig.autoInsertReply,
      is_default: sig.isDefault ?? true,
      updated_at: nowIso,
    };

    if (sig.id) {
      const { data } = await admin
        .from("email_signatures")
        .update(payload)
        .eq("id", sig.id)
        .select("*")
        .single();
      if (!data) return null;
      return {
        id: data.id,
        emailAccountId: data.email_account_id,
        name: data.name,
        htmlContent: data.html_content,
        autoInsertNew: data.auto_insert_new,
        autoInsertReply: data.auto_insert_reply,
        isDefault: data.is_default,
      };
    }

    const { data } = await admin
      .from("email_signatures")
      .insert(payload)
      .select("*")
      .single();
    if (!data) return null;
    return {
      id: data.id,
      emailAccountId: data.email_account_id,
      name: data.name,
      htmlContent: data.html_content,
      autoInsertNew: data.auto_insert_new,
      autoInsertReply: data.auto_insert_reply,
      isDefault: data.is_default,
    };
  } catch {
    return null;
  }
}

export async function deleteSignatureInDb(id: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    await admin
      .from("email_signatures")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", id);
  } catch {}
}

// ─── Bloco C: CRM Link, Notas Internas, Follow-up & Tracking ────────────────

export async function updateThreadCrmInDb(
  emailAccountId: string,
  organizationId: string | null,
  params: {
    externalThreadId: string;
    leadId?: string | null;
    contactId?: string | null;
    ownerId?: string | null;
    ownerName?: string | null;
    followUpIfNoReplyAt?: string | null;
  }
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return;
    const nowIso = new Date().toISOString();

    await admin.from("email_threads").upsert(
      {
        organization_id: organizationId,
        email_account_id: emailAccountId,
        external_thread_id: params.externalThreadId,
        updated_at: nowIso,
      },
      { onConflict: "email_account_id,external_thread_id" }
    );

    const patch: Record<string, any> = { updated_at: nowIso };
    if (params.leadId !== undefined) patch.lead_id = params.leadId;
    if (params.contactId !== undefined) patch.contact_id = params.contactId;
    if (params.ownerId !== undefined) {
      patch.owner_id =
        params.ownerId && /^[0-9a-f-]{36}$/i.test(params.ownerId)
          ? params.ownerId
          : null;
    }
    if (params.ownerName !== undefined) patch.owner_name = params.ownerName;
    if (params.followUpIfNoReplyAt !== undefined) {
      patch.follow_up_if_no_reply_at = params.followUpIfNoReplyAt;
    }

    await admin
      .from("email_threads")
      .update(patch)
      .eq("email_account_id", emailAccountId)
      .eq("external_thread_id", params.externalThreadId);
  } catch {}
}

export async function listAwaitingReplyThreadIdsInDb(
  emailAccountId: string
): Promise<Set<string>> {
  const set = new Set<string>();
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return set;
    const { data } = await admin
      .from("email_threads")
      .select("external_thread_id")
      .eq("email_account_id", emailAccountId)
      .is("deleted_at", null)
      .not("follow_up_if_no_reply_at", "is", null);

    for (const r of data || []) {
      if (r.external_thread_id) set.add(r.external_thread_id);
    }
  } catch {}
  return set;
}

export async function saveEmailInternalNoteInDb(
  emailAccountId: string,
  organizationId: string | null,
  params: { externalThreadId: string; authorEmail: string; text: string }
): Promise<{ id: string; text: string; authorEmail: string; createdAt: string } | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const nowIso = new Date().toISOString();

    const { data: thread } = await admin
      .from("email_threads")
      .upsert(
        {
          organization_id: organizationId,
          email_account_id: emailAccountId,
          external_thread_id: params.externalThreadId,
          updated_at: nowIso,
        },
        { onConflict: "email_account_id,external_thread_id" }
      )
      .select("id")
      .single();

    if (!thread?.id) return null;

    const noteId = `enote-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const { data: inserted } = await admin
      .from("email_messages")
      .insert({
        organization_id: organizationId,
        email_account_id: emailAccountId,
        thread_id: thread.id,
        external_message_id: noteId,
        message_kind: "internal_note",
        sender_email: params.authorEmail,
        sender_name: "Nota interna",
        subject: "Nota interna",
        snippet: params.text.slice(0, 120),
        body_text: params.text.trim(),
        is_read: true,
        sent_at: nowIso,
      })
      .select("id, body_text, sender_email, sent_at")
      .single();

    if (!inserted) return null;
    return {
      id: inserted.id,
      text: inserted.body_text,
      authorEmail: inserted.sender_email,
      createdAt: inserted.sent_at,
    };
  } catch {
    return null;
  }
}

export async function listEmailInternalNotesInDb(
  emailAccountId: string,
  externalThreadId: string
): Promise<{ id: string; text: string; authorEmail: string; createdAt: string }[]> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return [];

    const { data: thread } = await admin
      .from("email_threads")
      .select("id")
      .eq("email_account_id", emailAccountId)
      .eq("external_thread_id", externalThreadId)
      .maybeSingle();

    if (!thread?.id) return [];

    const { data } = await admin
      .from("email_messages")
      .select("id, body_text, sender_email, sent_at")
      .eq("thread_id", thread.id)
      .eq("message_kind", "internal_note")
      .is("deleted_at", null)
      .order("sent_at", { ascending: true });

    return (data || []).map((r: any) => ({
      id: r.id,
      text: r.body_text,
      authorEmail: r.sender_email,
      createdAt: r.sent_at,
    }));
  } catch {
    return [];
  }
}

export async function recordEmailTrackingEventInDb(params: {
  token: string;
  eventType: "open" | "click";
  targetUrl?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin || !params.token) return;

    const { data: msg } = await admin
      .from("email_messages")
      .select("id, organization_id, open_count, click_count")
      .eq("tracking_token", params.token)
      .maybeSingle();

    if (!msg?.id) return;

    await admin.from("email_tracking_events").insert({
      organization_id: msg.organization_id || null,
      message_id: msg.id,
      event_type: params.eventType,
      target_url: params.targetUrl || null,
      user_agent: params.userAgent || null,
    });

    await admin
      .from("email_messages")
      .update(
        params.eventType === "open"
          ? {
              open_count: Number(msg.open_count || 0) + 1,
              last_opened_at: new Date().toISOString(),
            }
          : {
              click_count: Number(msg.click_count || 0) + 1,
            }
      )
      .eq("id", msg.id);
  } catch {}
}

// ─── Bloco D: Busca Indexada (Remetente, Assunto, Corpo e Anexos) ──────────

export async function searchEmailsInDb(
  emailAccountId: string,
  query: string
): Promise<Set<string>> {
  const matchedExternalIds = new Set<string>();
  try {
    const admin = createSupabaseAdminClient();
    const q = query.trim();
    if (!admin || q.length < 2) return matchedExternalIds;

    const pattern = `%${q.replace(/[%_]/g, "")}%`;
    const [msgRes, attRes] = await Promise.all([
      admin
        .from("email_messages")
        .select("external_message_id, email_threads(external_thread_id)")
        .eq("email_account_id", emailAccountId)
        .is("deleted_at", null)
        .or(`subject.ilike.${pattern},sender_email.ilike.${pattern},body_text.ilike.${pattern}`)
        .limit(40),
      admin
        .from("email_attachments")
        .select("email_messages(external_message_id, email_account_id)")
        .ilike("filename", pattern)
        .limit(30),
    ]);

    for (const m of (msgRes.data || []) as any[]) {
      if (m.external_message_id) matchedExternalIds.add(m.external_message_id);
      if (m.email_threads?.external_thread_id) matchedExternalIds.add(m.email_threads.external_thread_id);
    }
    for (const a of (attRes.data || []) as any[]) {
      const em = a?.email_messages;
      if (em?.email_account_id === emailAccountId && em?.external_message_id) {
        matchedExternalIds.add(em.external_message_id);
      }
    }
  } catch {}
  return matchedExternalIds;
}

// ─── Refinamentos Finais: historyId, Despertar por Resposta & Contadores ────

export async function getAccountHistoryIdInDb(emailAccountId: string): Promise<string | null> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return null;
    const { data } = await admin
      .from("email_accounts")
      .select("history_id")
      .eq("id", emailAccountId)
      .maybeSingle();
    return data?.history_id || null;
  } catch {
    return null;
  }
}

export async function updateAccountHistoryIdInDb(
  emailAccountId: string,
  historyId: string
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin || !historyId) return;
    await admin
      .from("email_accounts")
      .update({ history_id: historyId, updated_at: new Date().toISOString() })
      .eq("id", emailAccountId);
  } catch {}
}

export async function cancelSnoozeAndFollowUpOnClientReplyInDb(
  emailAccountId: string,
  ownEmail: string,
  messages: EmailMessage[]
): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin || messages.length === 0) return;

    const self = ownEmail.trim().toLowerCase();
    const clientThreadIds = Array.from(
      new Set(
        messages
          .filter((m) => extractEmailAddress(m.from) !== self)
          .map((m) => m.threadId || m.id)
          .filter(Boolean)
      )
    );
    if (clientThreadIds.length === 0) return;

    const nowIso = new Date().toISOString();
    await admin
      .from("email_threads")
      .update({
        snoozed_until: null,
        follow_up_if_no_reply_at: null,
        folder: "inbox",
        updated_at: nowIso,
      })
      .eq("email_account_id", emailAccountId)
      .in("external_thread_id", clientThreadIds)
      .or("snoozed_until.not.is.null,follow_up_if_no_reply_at.not.is.null");
  } catch {}
}

export async function getFolderCountsFromDb(emailAccountId: string): Promise<{
  drafts: number;
  scheduled: number;
  snoozed: number;
  awaitingReply: number;
}> {
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return { drafts: 0, scheduled: 0, snoozed: 0, awaitingReply: 0 };

    const [draftsRes, schedRes, snoozedRes, awaitRes] = await Promise.all([
      admin
        .from("email_messages")
        .select("id", { count: "exact", head: true })
        .eq("email_account_id", emailAccountId)
        .eq("is_draft", true)
        .is("deleted_at", null),
      admin
        .from("email_messages")
        .select("id", { count: "exact", head: true })
        .eq("email_account_id", emailAccountId)
        .eq("scheduled_status", "pending")
        .is("deleted_at", null),
      admin
        .from("email_threads")
        .select("id", { count: "exact", head: true })
        .eq("email_account_id", emailAccountId)
        .is("deleted_at", null)
        .not("snoozed_until", "is", null),
      admin
        .from("email_threads")
        .select("id", { count: "exact", head: true })
        .eq("email_account_id", emailAccountId)
        .is("deleted_at", null)
        .not("follow_up_if_no_reply_at", "is", null),
    ]);

    return {
      drafts: draftsRes.count || 0,
      scheduled: schedRes.count || 0,
      snoozed: snoozedRes.count || 0,
      awaitingReply: awaitRes.count || 0,
    };
  } catch {
    return { drafts: 0, scheduled: 0, snoozed: 0, awaitingReply: 0 };
  }
}
