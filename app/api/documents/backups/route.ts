import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import {
  downloadFromIndependentBackup,
  getIndependentBackupConfig,
  uploadToIndependentBackup,
} from "@/lib/documents/independent-backup";

export const dynamic = "force-dynamic";
const BUCKET = "sumios-documents";

export async function GET() {
  const auth = await requireOrgContext(["owner", "admin", "member", "viewer"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;
  const backupCfg = getIndependentBackupConfig();

  const [docsRes, versRes, backupsRes] = await Promise.all([
    ctx.admin
      .from("documents")
      .select("id, external_id, name, category, file_type, size_label, size_bytes, client_name, current_version, sync_status, last_sync_error, deleted_at, checksum_sha256, updated_at")
      .eq("organization_id", ctx.organizationId)
      .order("updated_at", { ascending: false }),
    ctx.admin
      .from("document_versions")
      .select("id, document_id, version_number, storage_path, size_bytes, checksum_sha256, change_note, created_at")
      .eq("organization_id", ctx.organizationId)
      .order("version_number", { ascending: false }),
    ctx.admin
      .from("document_backups")
      .select("id, document_id, version_id, provider, bucket, object_key, status, verified_at, error_text")
      .eq("organization_id", ctx.organizationId)
      .order("created_at", { ascending: false }),
  ]);

  if (docsRes.error) {
    return NextResponse.json({
      schemaReady: false,
      providerConfigured: backupCfg.configured,
      provider: backupCfg.provider,
      error: docsRes.error.message,
      documents: [],
      trash: [],
    });
  }

  const versionsByDoc = new Map<string, any[]>();
  for (const v of versRes.data || []) {
    if (!versionsByDoc.has(v.document_id)) versionsByDoc.set(v.document_id, []);
    versionsByDoc.get(v.document_id)!.push(v);
  }

  const backupsByVersion = new Map<string, any>();
  let lastVerifiedBackupAt: string | null = null;
  let verifiedBackups = 0;
  let failedBackups = 0;

  for (const b of backupsRes.data || []) {
    backupsByVersion.set(b.version_id, b);
    if (b.status === "verified") {
      verifiedBackups += 1;
      if (b.verified_at && (!lastVerifiedBackupAt || b.verified_at > lastVerifiedBackupAt)) {
        lastVerifiedBackupAt = b.verified_at;
      }
    } else if (b.status === "failed") {
      failedBackups += 1;
    }
  }

  const allDocs = (docsRes.data || []).map((d) => {
    const vers = (versionsByDoc.get(d.id) || []).map((v) => ({
      ...v,
      backup: backupsByVersion.get(v.id) || null,
    }));
    return {
      ...d,
      versions: vers,
    };
  });

  return NextResponse.json({
    schemaReady: true,
    providerConfigured: backupCfg.configured,
    provider: backupCfg.provider,
    bucket: backupCfg.bucket || null,
    lastVerifiedBackupAt,
    stats: {
      activeCount: allDocs.filter((d) => !d.deleted_at).length,
      trashCount: allDocs.filter((d) => Boolean(d.deleted_at)).length,
      versionsCount: (versRes.data || []).length,
      verifiedBackups,
      failedBackups,
    },
    documents: allDocs.filter((d) => !d.deleted_at),
    trash: allDocs.filter((d) => Boolean(d.deleted_at)),
  });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const backupCfg = getIndependentBackupConfig();

  if (action === "backup_pending") {
    if (!backupCfg.configured) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error: "Configure BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID e BACKUP_S3_SECRET_ACCESS_KEY para ativar o backup independente.",
        },
        { status: 400 }
      );
    }

    const { data: versions } = await ctx.admin
      .from("document_versions")
      .select("id, document_id, storage_path, size_bytes, mime_type, checksum_sha256")
      .eq("organization_id", ctx.organizationId);

    const { data: verifiedRows } = await ctx.admin
      .from("document_backups")
      .select("version_id")
      .eq("organization_id", ctx.organizationId)
      .eq("provider", backupCfg.provider)
      .eq("status", "verified");

    const alreadyVerified = new Set((verifiedRows || []).map((r) => r.version_id));
    let backedUp = 0;
    let failed = 0;

    for (const v of versions || []) {
      if (alreadyVerified.has(v.id)) continue;
      const { data: blob, error: dlErr } = await ctx.admin.storage.from(BUCKET).download(v.storage_path);
      if (dlErr || !blob) {
        failed += 1;
        continue;
      }
      const buffer = Buffer.from(await blob.arrayBuffer());
      const res = await uploadToIndependentBackup({
        objectKey: v.storage_path,
        buffer,
        contentType: v.mime_type || "application/octet-stream",
        expectedSha256: v.checksum_sha256,
      });

      await ctx.admin.from("document_backups").upsert(
        {
          organization_id: ctx.organizationId,
          document_id: v.document_id,
          version_id: v.id,
          provider: backupCfg.provider,
          bucket: backupCfg.bucket,
          object_key: v.storage_path,
          checksum_sha256: v.checksum_sha256,
          size_bytes: buffer.length,
          etag: res.etag || null,
          status: res.verified ? "verified" : "failed",
          verified_at: res.verified ? new Date().toISOString() : null,
          error_text: res.error || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "version_id,provider,object_key" }
      );

      if (res.verified) backedUp += 1;
      else failed += 1;
    }

    return NextResponse.json({ ok: true, backedUp, failed });
  }

  if (action === "restore_from_backup") {
    const versionId = String(body.versionId || "").trim();
    if (!versionId) {
      return NextResponse.json({ ok: false, error: "versionId obrigatório" }, { status: 400 });
    }

    const { data: ver } = await ctx.admin
      .from("document_versions")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("id", versionId)
      .single();

    if (!ver) {
      return NextResponse.json({ ok: false, error: "Versão não encontrada" }, { status: 404 });
    }

    const dl = await downloadFromIndependentBackup({
      objectKey: ver.storage_path,
      expectedSha256: ver.checksum_sha256,
    });

    if (!dl.ok || !dl.buffer) {
      return NextResponse.json({ ok: false, error: dl.error || "Falha ao restaurar" }, { status: 500 });
    }

    const actualHash = createHash("sha256").update(dl.buffer).digest("hex");
    if (actualHash !== ver.checksum_sha256) {
      return NextResponse.json({ ok: false, error: "Hash SHA-256 inválido" }, { status: 422 });
    }

    const { error: upErr } = await ctx.admin.storage
      .from(BUCKET)
      .upload(ver.storage_path, dl.buffer, {
        contentType: ver.mime_type || "application/octet-stream",
        upsert: true,
      });

    if (upErr) {
      return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 });
    }

    await ctx.admin
      .from("documents")
      .update({
        storage_path: ver.storage_path,
        checksum_sha256: ver.checksum_sha256,
        size_bytes: dl.buffer.length,
        current_version: ver.version_number,
        deleted_at: null,
        sync_status: "synced",
        updated_at: new Date().toISOString(),
      })
      .eq("id", ver.document_id)
      .eq("organization_id", ctx.organizationId);

    return NextResponse.json({
      ok: true,
      restoredFromBackup: true,
      checksumVerified: true,
      versionNumber: ver.version_number,
    });
  }

  return NextResponse.json({ ok: false, error: "Ação inválida" }, { status: 400 });
}
