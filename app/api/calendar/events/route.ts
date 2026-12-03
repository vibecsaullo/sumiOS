import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { createCalendarEvent, listCalendarEventsInWindow } from "@/lib/calendar/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOrgContext();
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const start = searchParams.get("start");
    const end = searchParams.get("end");
    if (!start || !end) {
      return NextResponse.json(
        { success: false, error: "Parâmetros 'start' e 'end' (ISO UTC) são obrigatórios." },
        { status: 400 }
      );
    }

    const events = await listCalendarEventsInWindow(auth.ctx, {
      start,
      end,
      ownerId: searchParams.get("ownerId"),
      status: searchParams.get("status"),
      category: searchParams.get("category"),
      leadId: searchParams.get("leadId"),
      kind: searchParams.get("kind"),
    });

    return NextResponse.json({ success: true, events });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao consultar eventos do calendário." },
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
    if (!body?.title || !body?.start_at || !body?.end_at) {
      return NextResponse.json(
        { success: false, error: "Campos 'title', 'start_at' e 'end_at' são obrigatórios." },
        { status: 400 }
      );
    }

    const res = await createCalendarEvent(auth.ctx, body);
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error: res.error,
          conflictingEvent: res.conflictingEvent,
        },
        { status: res.status }
      );
    }

    return NextResponse.json({ success: true, event: res.event }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao criar evento." },
      { status: 500 }
    );
  }
}
