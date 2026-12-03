import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { deleteCalendarEvent, updateCalendarEvent } from "@/lib/calendar/service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const body = await request.json();
    const res = await updateCalendarEvent(auth.ctx, context.params.id, body);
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

    return NextResponse.json({
      success: true,
      event: res.event,
      waitlistSuggestions: res.waitlistSuggestions || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao atualizar evento." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireOrgContext(["owner", "admin", "member"]);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const res = await deleteCalendarEvent(auth.ctx, context.params.id);
    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao excluir evento." },
      { status: 500 }
    );
  }
}
