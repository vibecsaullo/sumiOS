import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";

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

    if (!rawId || !(file instanceof Blob)) {
      return NextResponse.json({ ok: false, error: "Arquivo ou ID ausente" }, { status: 400 });
    }

    const safeId = sanitizeDocId(rawId);
    const storagePath = `${ctx.organizationId}/${safeId}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const serverChecksum = createHash("sha256").update(buffer).digest("hex");

    if (clientChecksum && clientChecksum !== serverChecksum) {
      return NextResponse.json(
        { ok: false, verified: false, error: "Falha na verificação de integridade SHA-256" },
        { status: 422 }
      );
    }

    const { error: upErr } = await ctx.admin.storage
      .from(BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: true,
      });

    if (upErr) {
      return NextResponse.json(
        { ok: false, verified: false, error: upErr.message },
        { status: 500 }
      );
    }

    // Atualiza metadados na tabela documents (se já criada)
    await ctx.admin
      .from("documents")
      .update({
        storage_bucket: BUCKET,
        storage_path: storagePath,
        size_bytes: buffer.length,
        mime_type: file.type || "application/octet-stream",
        checksum_sha256: serverChecksum,
        migrated_from_idb: migratedFromIdb,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", ctx.organizationId)
      .eq("external_id", rawId);

    return NextResponse.json({
      ok: true,
      verified: true,
      storagePath,
      sizeBytes: buffer.length,
      checksum: serverChecksum,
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
  if (!rawId) {
    return NextResponse.json({ ok: false, error: "ID ausente" }, { status: 400 });
  }

  const safeId = sanitizeDocId(rawId);
  const storagePath = `${ctx.organizationId}/${safeId}`;
  const { data, error } = await ctx.admin.storage.from(BUCKET).download(storagePath);

  if (error || !data) {
    return NextResponse.json({ ok: false, error: "Arquivo não encontrado na nuvem" }, { status: 404 });
  }

  return new Response(data, {
    headers: {
      "Content-Type": data.type || "application/octet-stream",
      "Cache-Control": "private, max-age=300",
    },
  });
}

export async function DELETE(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const rawId = String(searchParams.get("id") || "").trim();
  if (!rawId) {
    return NextResponse.json({ ok: false, error: "ID ausente" }, { status: 400 });
  }

  const safeId = sanitizeDocId(rawId);
  const storagePath = `${ctx.organizationId}/${safeId}`;
  const { error } = await ctx.admin.storage.from(BUCKET).remove([storagePath]);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
