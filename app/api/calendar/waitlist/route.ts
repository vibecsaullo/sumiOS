import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import {
  createWaitlistEntry,
  deleteWaitlistEntry,
  listWaitlist,
  updateWaitlistEntry,
} from "@/lib/calendar/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const items = await listWaitlist(auth.ctx, searchParams.get("status"));
    return NextResponse.json({ success: true, items });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao carregar lista de espera." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    if (!body?.client_name) {
      return NextResponse.json(
        { success: false, error: "Campo 'client_name' é obrigatório." },
        { status: 400 }
      );
    }
    const item = await createWaitlistEntry(auth.ctx, body);
    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao adicionar na lista de espera." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    if (!body?.id) {
      return NextResponse.json(
        { success: false, error: "Campo 'id' é obrigatório." },
        { status: 400 }
      );
    }
    const item = await updateWaitlistEntry(auth.ctx, body.id, body);
    return NextResponse.json({ success: true, item });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao atualizar lista de espera." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Parâmetro 'id' é obrigatório." },
        { status: 400 }
      );
    }
    await deleteWaitlistEntry(auth.ctx, id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao remover da lista de espera." },
      { status: 500 }
    );
  }
}
