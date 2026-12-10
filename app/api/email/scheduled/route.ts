import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import { sendGmailMessage } from "@/lib/email/google";
import { sendMicrosoftGraphEmail } from "@/lib/email/microsoft";
import {
  deleteDraftOrScheduledInDb,
  ensureEmailAccountInDb,
  listScheduledEmailsFromDb,
  updateScheduledEmailInDb,
} from "@/lib/email/repository";
import { requireModuleOrgContext } from "@/lib/supabase/org";
import type { UserEmailConnection } from "@/lib/email/types";

export const dynamic = "force-dynamic";

function toConn(userId: string, acc: any): UserEmailConnection {
  return {
    id: acc.id,
    userId,
    provider: acc.provider,
    emailAddress: acc.email,
    accessToken: acc.tokens.accessToken,
    refreshToken: acc.tokens.refreshToken,
    expiresAt: acc.tokens.expiresAt,
    createdAt: acc.createdAt || new Date().toISOString(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ scheduled: [] });

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (!dbAcc?.accountId) return NextResponse.json({ scheduled: [] });

    // Despachar pendentes vencidos antes de listar
    const { searchParams } = new URL(req.url);
    if (searchParams.get("dispatch") === "1") {
      const due = await listScheduledEmailsFromDb(dbAcc.accountId, true);
      const conn = toConn(userId, acc);
      for (const item of due) {
        try {
          if (!conn.accessToken.startsWith("mock_")) {
            if (conn.provider === "google") {
              await sendGmailMessage(conn, item);
            } else {
              await sendMicrosoftGraphEmail(conn, item);
            }
          }
          await updateScheduledEmailInDb(item.id, { scheduledStatus: "sent", isDraft: false });
        } catch {
          await updateScheduledEmailInDb(item.id, { scheduledStatus: "failed" });
        }
      }
    }

    const scheduled = await listScheduledEmailsFromDb(dbAcc.accountId, false);
    return NextResponse.json({ scheduled });
  } catch (err: any) {
    return NextResponse.json({ scheduled: [], error: err?.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });

    const { id, action, scheduledAt, subject, body } = await req.json();
    if (!id || !action) {
      return NextResponse.json({ error: "id e action são obrigatórios" }, { status: 400 });
    }

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (!dbAcc?.accountId) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 });

    if (action === "cancelToDraft") {
      await updateScheduledEmailInDb(id, {
        scheduledStatus: "cancelled",
        scheduledAt: null,
        isDraft: true,
      });
      return NextResponse.json({ success: true });
    }

    if (action === "reschedule") {
      await updateScheduledEmailInDb(id, {
        scheduledAt,
        scheduledStatus: "pending",
        ...(subject !== undefined ? { subject } : {}),
        ...(body !== undefined ? { body } : {}),
      });
      return NextResponse.json({ success: true });
    }

    if (action === "sendNow") {
      const list = await listScheduledEmailsFromDb(dbAcc.accountId, false);
      const target = list.find((s) => s.id === id);
      if (!target) return NextResponse.json({ error: "Agendamento não encontrado" }, { status: 404 });

      const conn = toConn(userId, acc);
      if (!conn.accessToken.startsWith("mock_")) {
        if (conn.provider === "google") {
          await sendGmailMessage(conn, target);
        } else {
          await sendMicrosoftGraphEmail(conn, target);
        }
      }
      await updateScheduledEmailInDb(id, { scheduledStatus: "sent", isDraft: false });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
    await deleteDraftOrScheduledInDb(id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
