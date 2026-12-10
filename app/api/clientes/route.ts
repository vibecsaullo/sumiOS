import { NextRequest, NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import {
  createOrUpdateClientInDb,
  queryClientsServerSideInDb,
} from "@/lib/clients/repository";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (!auth.ctx.allowedModules.clients) {
      return NextResponse.json({ error: "Sem permissão para acessar Clientes" }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);

    const effectiveOwnerId =
      auth.ctx.dataScope === "own" ? auth.ctx.userId : searchParams.get("ownerId") || "";

    const tagsParam = searchParams.get("tags") || "";
    const result = await queryClientsServerSideInDb(auth.ctx.userId, {
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 25),
      q: searchParams.get("q") || "",
      status: searchParams.get("status") || "todos",
      ownerId: effectiveOwnerId,
      originChannel: searchParams.get("originChannel") || "all",
      tags: tagsParam ? tagsParam.split(",").map((s) => s.trim()).filter(Boolean) : [],
      tagMode: searchParams.get("tagMode") === "all" ? "all" : "any",
      hasWhatsapp: (searchParams.get("hasWhatsapp") as any) || "all",
      hasEmail: (searchParams.get("hasEmail") as any) || "all",
      inactiveDays: Number(searchParams.get("inactiveDays") || 0),
      periodFrom: searchParams.get("periodFrom") || undefined,
      periodTo: searchParams.get("periodTo") || undefined,
      sortBy: (searchParams.get("sortBy") as any) || "created_at",
      sortDir: searchParams.get("sortDir") === "asc" ? "asc" : "desc",
      trash: searchParams.get("trash") === "1",
      allMatchingIdsOnly: searchParams.get("allIds") === "1",
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { clients: [], totalActive: 0, filteredTotal: 0, newInPeriod: 0, error: err?.message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!auth.ctx.allowedModules.clients) {
      return NextResponse.json({ success: false, error: "Sem permissão para acessar Clientes" }, { status: 403 });
    }
    const body = await req.json();
    const res = await createOrUpdateClientInDb(auth.ctx.userId, body);
    if (!res.ok) {
      const existing = res.duplicateConflict?.existingClient;
      const isPhoneOwned =
        res.duplicateConflict?.field === "phone" && existing;
      return NextResponse.json(
        {
          success: false,
          error: res.error,
          duplicateConflict: res.duplicateConflict,
          ...(isPhoneOwned
            ? {
                code: "CONTACT_ALREADY_OWNED",
                client_id: existing.id,
                owner_id: existing.ownerId || null,
                owner_name: existing.ownerName || "Outro membro da equipe",
                contact_name: existing.crmName || existing.name,
                created_at: existing.createdAt,
              }
            : {}),
        },
        { status: res.status }
      );
    }
    return NextResponse.json({ success: true, client: res.client }, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireOrgContext();
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!auth.ctx.allowedModules.clients) {
      return NextResponse.json({ success: false, error: "Sem permissão para acessar Clientes" }, { status: 403 });
    }
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
    }
    const res = await createOrUpdateClientInDb(auth.ctx.userId, body);
    if (!res.ok) {
      const existing = res.duplicateConflict?.existingClient;
      const isPhoneOwned =
        res.duplicateConflict?.field === "phone" && existing;
      return NextResponse.json(
        {
          success: false,
          error: res.error,
          duplicateConflict: res.duplicateConflict,
          ...(isPhoneOwned
            ? {
                code: "CONTACT_ALREADY_OWNED",
                client_id: existing.id,
                owner_id: existing.ownerId || null,
                owner_name: existing.ownerName || "Outro membro da equipe",
                contact_name: existing.crmName || existing.name,
                created_at: existing.createdAt,
              }
            : {}),
        },
        { status: res.status }
      );
    }
    return NextResponse.json({ success: true, client: res.client });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message }, { status: 500 });
  }
}
