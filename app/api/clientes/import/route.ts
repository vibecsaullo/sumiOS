import { NextRequest, NextResponse } from "next/server";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import { createOrUpdateClientInDb } from "@/lib/clients/repository";
import type { ClientItem } from "@/components/clientes/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("clients");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const {
      rows,
      duplicatePolicy = "ignore",
    }: {
      rows: Array<Partial<ClientItem> & { _rowIndex?: number }>;
      duplicatePolicy?: "ignore" | "enrich" | "update";
    } = await req.json();

    if (!Array.isArray(rows)) {
      return NextResponse.json({ error: "rows inválido" }, { status: 400 });
    }

    let imported = 0;
    let updated = 0;
    let ignored = 0;
    const errors: { rowIndex: number; name: string; reason: string; raw: any }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowIndex = row._rowIndex ?? i + 1;
      const res = await createOrUpdateClientInDb(userId, row);

      if (res.ok) {
        imported++;
        continue;
      }

      if (res.duplicateConflict) {
        if (duplicatePolicy === "ignore") {
          ignored++;
          continue;
        }
        const existing = res.duplicateConflict.existingClient;
        const mergedPayload: Partial<ClientItem> & { id: string; forceOverwrite: boolean } =
          duplicatePolicy === "enrich"
            ? {
                id: existing.id,
                forceOverwrite: true,
                name: existing.name || row.name,
                contact: existing.contact || row.contact,
                email: existing.email || row.email,
                phone: existing.phone || row.phone,
                document: existing.document || row.document,
                segment: existing.segment && existing.segment !== "Outro" ? existing.segment : row.segment || "Outro",
                originChannel:
                  existing.originChannel && existing.originChannel !== "nao_informado"
                    ? existing.originChannel
                    : row.originChannel,
                ownerName: existing.ownerName || row.ownerName,
                tags: Array.from(new Set([...(existing.tags || []), ...(row.tags || [])])),
                notes: existing.notes || row.notes,
              }
            : {
                id: existing.id,
                forceOverwrite: true,
                name: row.name || existing.name,
                contact: row.contact ?? existing.contact,
                email: row.email ?? existing.email,
                phone: row.phone ?? existing.phone,
                document: row.document ?? existing.document,
                segment: row.segment || existing.segment,
                originChannel: row.originChannel || existing.originChannel,
                ownerName: row.ownerName ?? existing.ownerName,
                tags: row.tags && row.tags.length > 0 ? row.tags : existing.tags,
                notes: row.notes ?? existing.notes,
              };

        const updRes = await createOrUpdateClientInDb(userId, mergedPayload);
        if (updRes.ok) updated++;
        else {
          errors.push({
            rowIndex,
            name: String(row.name || ""),
            reason: updRes.error || "Falha ao atualizar duplicado",
            raw: row,
          });
        }
        continue;
      }

      errors.push({
        rowIndex,
        name: String(row.name || ""),
        reason: res.error || "Erro de validação",
        raw: row,
      });
    }

    return NextResponse.json({
      success: true,
      imported,
      updated,
      ignored,
      errors,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
