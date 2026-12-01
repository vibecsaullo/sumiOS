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

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

export async function POST(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  try {
    const form = await request.formData();
    const rawId = String(form.get("id") || "").trim();
    const file = form.get("file");
    const clientChecksum = String(form.get("checksum") || "").trim();
    const migratedFromIdb = String(form.get("migratedFromIdb") || "") === "true";
    const name = String(form.get("name") || "").trim() || rawId;
    const category = String(form.get("category") || "assets").trim();
    const fileType = String(form.get("fileType") || "other").trim();
    const sizeLabel = String(form.get("sizeLabel") || "").trim();
    const clientName = String(form.get("clientName") || "").trim();
    const changeNote = String(form.get("changeNote") || "").trim();

    if (!rawId || !(file instanceof Blob)) {
      return NextResponse.json({ ok: false, error: "Arquivo ou ID ausente" }, { status: 400 });
    }

    const safeId = sanitizeDocId(rawId);
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const serverChecksum = createHash("sha256").update(buffer).digest("hex");

    if (clientChecksum && clientChecksum !== serverChecksum) {
      return NextResponse.json(
        { ok: false, verified: false, error: "Falha na verificação de integridade SHA-256" },
        { status: 422 }
      );
    }

    // 1. Buscar documento existente para determinar próxima versão (nunca sobrescrever versão anterior)
    const { data: existingDoc } = await ctx.admin
      .from("documents")
      .select("id, current_version")
      .eq("organization_id", ctx.organizationId)
      .eq("external_id", rawId)
      .maybeSingle();

    let documentUuid = existingDoc?.id as string | undefined;
    let nextVersion = 1;

    if (documentUuid) {
      // Idempotência: se a última versão já possui exatamente o mesmo SHA-256, evita duplicar versão
      const { data: latestVer } = await ctx.admin
        .from("document_versions")
        .select("id, version_number, checksum_sha256, storage_path")
        .eq("organization_id", ctx.organizationId)
        .eq("document_id", documentUuid)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestVer && latestVer.checksum_sha256 === serverChecksum) {
        return NextResponse.json({
          ok: true,
          verified: true,
          deduplicated: true,
          versionNumber: latestVer.version_number,
          storagePath: latestVer.storage_path,
          sizeBytes: buffer.length,
          checksum: serverChecksum,
        });
      }

      nextVersion = Math.max(Number(existingDoc?.current_version || 0), Number(latestVer?.version_number || 0)) + 1;
    }

    const versionedPath = `${ctx.organizationId}/${safeId}/v${nextVersion}`;
    const mimeType = file.type || "application/octet-stream";

    // 2. Upload para Supabase Storage (caminho versionado imutável)
    const { error: upErr } = await ctx.admin.storage
      .from(BUCKET)
      .upload(versionedPath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (upErr) {
      // Fallback caso já exista objeto órfão com esse número de versão
      const { error: retryErr } = await ctx.admin.storage
        .from(BUCKET)
        .upload(versionedPath, buffer, { contentType: mimeType, upsert: true });
      if (retryErr) {
        return NextResponse.json(
          { ok: false, verified: false, error: retryErr.message },
          { status: 500 }
        );
      }
    }

    // 3. Upsert metadados do documento
    const safeCategory = ["contracts_signed", "drafts", "receipts", "assets"].includes(category)
      ? category
      : "assets";

    const { data: savedDoc, error: docErr } = await ctx.admin
      .from("documents")
      .upsert(
        {
          organization_id: ctx.organizationId,
          external_id: rawId,
          uploaded_by: ctx.userId,
          name,
          category: safeCategory,
          file_type: fileType,
          size_label: sizeLabel || `${Math.max(1, Math.round(buffer.length / 1024))} KB`,
          size_bytes: buffer.length,
          mime_type: mimeType,
          client_name: clientName,
          storage_bucket: BUCKET,
          storage_path: versionedPath,
          checksum_sha256: serverChecksum,
          migrated_from_idb: migratedFromIdb,
          current_version: nextVersion,
          sync_status: "synced",
          last_sync_error: null,
          deleted_at: null,
          deleted_by: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,external_id" }
      )
      .select("id")
      .single();

    if (docErr || !savedDoc?.id) {
      return NextResponse.json(
        { ok: false, verified: false, error: docErr?.message || "Erro ao registrar documento" },
        { status: 500 }
      );
    }
    documentUuid = savedDoc.id;

    // 4. Registrar versão imutável em document_versions
    const { data: savedVer } = await ctx.admin
      .from("document_versions")
      .upsert(
        {
          organization_id: ctx.organizationId,
          document_id: documentUuid,
          version_number: nextVersion,
          storage_bucket: BUCKET,
          storage_path: versionedPath,
          size_bytes: buffer.length,
          mime_type: mimeType,
          checksum_sha256: serverChecksum,
          change_note: changeNote || (nextVersion === 1 ? "Versão inicial" : `Atualização v${nextVersion}`),
          created_by: ctx.userId,
        },
        { onConflict: "document_id,version_number" }
      )
      .select("id")
      .single();

    // 5. Disparar backup independente automático (se configurado)
    let backupStatus: "verified" | "failed" | "not_configured" = "not_configured";
    const backupCfg = getIndependentBackupConfig();
    if (backupCfg.configured && savedVer?.id) {
      const backupRes = await uploadToIndependentBackup({
        objectKey: versionedPath,
        buffer,
        contentType: mimeType,
        expectedSha256: serverChecksum,
      });
      backupStatus = backupRes.verified ? "verified" : "failed";

      await ctx.admin.from("document_backups").upsert(
        {
          organization_id: ctx.organizationId,
          document_id: documentUuid,
          version_id: savedVer.id,
          provider: backupCfg.provider,
          bucket: backupCfg.bucket,
          object_key: versionedPath,
          checksum_sha256: serverChecksum,
          size_bytes: buffer.length,
          etag: backupRes.etag || null,
          status: backupRes.verified ? "verified" : "failed",
          verified_at: backupRes.verified ? new Date().toISOString() : null,
          error_text: backupRes.error || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "version_id,provider,object_key" }
      );
    }

    return NextResponse.json({
      ok: true,
      verified: true,
      documentId: documentUuid,
      versionNumber: nextVersion,
      storagePath: versionedPath,
      sizeBytes: buffer.length,
      checksum: serverChecksum,
      backupStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, verified: false, error: err?.message || "Erro no upload" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member", "viewer"]);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const rawId = String(searchParams.get("id") || "").trim();
  const versionParam = searchParams.get("version");
  if (!rawId) {
    return NextResponse.json({ ok: false, error: "ID ausente" }, { status: 400 });
  }

  const safeId = sanitizeDocId(rawId);
  let targetPath = `${ctx.organizationId}/${safeId}`;
  let expectedChecksum: string | undefined;

  const { data: docRow } = await ctx.admin
    .from("documents")
    .select("id, storage_path, checksum_sha256, current_version")
    .eq("organization_id", ctx.organizationId)
    .eq("external_id", rawId)
    .maybeSingle();

  if (docRow?.id) {
    if (versionParam) {
      const { data: verRow } = await ctx.admin
        .from("document_versions")
        .select("storage_path, checksum_sha256")
        .eq("organization_id", ctx.organizationId)
        .eq("document_id", docRow.id)
        .eq("version_number", Number(versionParam))
        .maybeSingle();
      if (verRow?.storage_path) {
        targetPath = verRow.storage_path;
        expectedChecksum = verRow.checksum_sha256;
      }
    } else if (docRow.storage_path) {
      targetPath = docRow.storage_path;
      expectedChecksum = docRow.checksum_sha256 || undefined;
    }
  }

  const { data, error } = await ctx.admin.storage.from(BUCKET).download(targetPath);

  if (!error && data) {
    return new Response(data, {
      headers: {
        "Content-Type": data.type || "application/octet-stream",
        "Cache-Control": "private, max-age=300",
      },
    });
  }

  // Fallback automático: tentar recuperar do backup independente
  const backupDownload = await downloadFromIndependentBackup({
    objectKey: targetPath,
    expectedSha256: expectedChecksum,
  });

  if (backupDownload.ok && backupDownload.buffer) {
    return new Response(new Uint8Array(backupDownload.buffer), {
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Restored-From-Backup": "true",
      },
    });
  }

  return NextResponse.json(
    { ok: false, error: "Arquivo não encontrado na nuvem nem no backup" },
    { status: 404 }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  const rawId = String(body.docId || "").trim();

  if (!rawId) {
    return NextResponse.json({ ok: false, error: "docId obrigatório" }, { status: 400 });
  }

  if (action === "restore_trash") {
    const { error } = await ctx.admin
      .from("documents")
      .update({ deleted_at: null, deleted_by: null, updated_at: new Date().toISOString() })
      .eq("organization_id", ctx.organizationId)
      .eq("external_id", rawId);

    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action === "restore_version") {
    const versionNumber = Number(body.versionNumber);
    if (!Number.isFinite(versionNumber) || versionNumber < 1) {
      return NextResponse.json({ ok: false, error: "Versão inválida" }, { status: 400 });
    }

    const { data: doc } = await ctx.admin
      .from("documents")
      .select("id, current_version")
      .eq("organization_id", ctx.organizationId)
      .eq("external_id", rawId)
      .single();

    if (!doc) return NextResponse.json({ ok: false, error: "Documento não encontrado" }, { status: 404 });

    const { data: targetVer } = await ctx.admin
      .from("document_versions")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("document_id", doc.id)
      .eq("version_number", versionNumber)
      .single();

    if (!targetVer) {
      return NextResponse.json({ ok: false, error: "Versão não encontrada" }, { status: 404 });
    }

    await ctx.admin
      .from("documents")
      .update({
        storage_path: targetVer.storage_path,
        checksum_sha256: targetVer.checksum_sha256,
        size_bytes: targetVer.size_bytes,
        mime_type: targetVer.mime_type,
        current_version: targetVer.version_number,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", doc.id)
      .eq("organization_id", ctx.organizationId);

    return NextResponse.json({ ok: true, restoredVersion: targetVer.version_number });
  }

  return NextResponse.json({ ok: false, error: "Ação desconhecida" }, { status: 400 });
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawId = String(searchParams.get("id") || "").trim();
  const permanent = searchParams.get("permanent") === "true";

  const auth = await requireOrgContext(permanent ? ["owner", "admin"] : ["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  if (!rawId) {
    return NextResponse.json({ ok: false, error: "ID ausente" }, { status: 400 });
  }

  // Padrão: Exclusão lógica (Lixeira segura — preserva versões e arquivos na nuvem)
  if (!permanent) {
    const { error } = await ctx.admin
      .from("documents")
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: ctx.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", ctx.organizationId)
      .eq("external_id", rawId);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, softDeleted: true });
  }

  // Exclusão definitiva (somente owner/admin via Lixeira)
  const { data: doc } = await ctx.admin
    .from("documents")
    .select("id, storage_path")
    .eq("organization_id", ctx.organizationId)
    .eq("external_id", rawId)
    .maybeSingle();

  if (doc?.id) {
    const { data: versions } = await ctx.admin
      .from("document_versions")
      .select("storage_path")
      .eq("organization_id", ctx.organizationId)
      .eq("document_id", doc.id);

    const paths = Array.from(
      new Set(
        [doc.storage_path, ...(versions || []).map((v) => v.storage_path)].filter(
          (p): p is string => Boolean(p)
        )
      )
    );
    if (paths.length > 0) {
      await ctx.admin.storage.from(BUCKET).remove(paths);
    }

    await ctx.admin
      .from("documents")
      .delete()
      .eq("id", doc.id)
      .eq("organization_id", ctx.organizationId);
  }

  return NextResponse.json({ ok: true, purged: true });
}
