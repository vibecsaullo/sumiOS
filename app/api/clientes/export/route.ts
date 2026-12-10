import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import {
  mapDbRowToClientItem,
  queryClientsServerSideInDb,
} from "@/lib/clients/repository";
import type { ClientItem } from "@/components/clientes/types";

export const dynamic = "force-dynamic";

const ALL_COLUMNS: { key: keyof ClientItem; label: string }[] = [
  { key: "name", label: "Nome / Empresa" },
  { key: "contact", label: "Contato" },
  { key: "email", label: "E-mail" },
  { key: "phone", label: "Telefone" },
  { key: "document", label: "CPF/CNPJ" },
  { key: "segment", label: "Segmento" },
  { key: "status", label: "Status" },
  { key: "originChannel", label: "Canal de Origem" },
  { key: "ownerName", label: "Responsável" },
  { key: "tags", label: "Tags" },
  { key: "manualBilled", label: "Faturamento Manual" },
  { key: "createdAt", label: "Criado em" },
];

function escapeCsvCell(val: unknown): string {
  const str = Array.isArray(val) ? val.join(", ") : String(val ?? "");
  return `"${str.replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("clients");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const { searchParams } = new URL(req.url);
    const idsParam = searchParams.get("ids");
    const colsParam = searchParams.get("cols");

    let items: ClientItem[] = [];
    if (idsParam) {
      const ids = idsParam.split(",").map((s) => s.trim()).filter(Boolean);
      const admin = createSupabaseAdminClient();
      if (admin && auth.ctx.organizationId && ids.length > 0) {
        let q = admin
          .from("clients")
          .select("*")
          .eq("organization_id", auth.ctx.organizationId)
          .in("id", ids);
        if (auth.ctx.dataScope === "own") {
          q = q.or(`owner_id.eq.${userId},owner_id.is.null`);
        }
        const { data } = await q;
        items = (data || []).map(mapDbRowToClientItem);
      }
    } else {
      const effectiveOwnerId =
        auth.ctx.dataScope === "own" ? userId : searchParams.get("ownerId") || "";
      const res = await queryClientsServerSideInDb(userId, {
        page: 1,
        pageSize: 10000,
        q: searchParams.get("q") || "",
        status: searchParams.get("status") || "todos",
        ownerId: effectiveOwnerId,
        originChannel: searchParams.get("originChannel") || "all",
        trash: searchParams.get("trash") === "1",
      });
      items = res.clients;
    }

    const selectedCols = colsParam
      ? ALL_COLUMNS.filter((c) => colsParam.split(",").includes(String(c.key)))
      : ALL_COLUMNS;

    const header = selectedCols.map((c) => escapeCsvCell(c.label)).join(";");
    const lines = items.map((item) =>
      selectedCols.map((c) => escapeCsvCell(item[c.key])).join(";")
    );
    const csv = `\uFEFF${[header, ...lines].join("\r\n")}`;
    const today = new Date().toISOString().slice(0, 10);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="clientes-crm-${today}.csv"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
