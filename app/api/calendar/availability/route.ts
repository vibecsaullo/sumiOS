import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { listAvailabilityRules, upsertAvailabilityRules } from "@/lib/calendar/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rules = await listAvailabilityRules(auth.ctx, searchParams.get("ownerId"));
    return NextResponse.json({ success: true, rules });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao carregar regras de expediente." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    if (!Array.isArray(body?.rules)) {
      return NextResponse.json(
        { success: false, error: "Lista 'rules' é obrigatória." },
        { status: 400 }
      );
    }
    const rules = await upsertAvailabilityRules(
      auth.ctx,
      body.ownerId ?? auth.ctx.userId,
      body.rules
    );
    return NextResponse.json({ success: true, rules });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao salvar regras de expediente." },
      { status: 500 }
    );
  }
}
