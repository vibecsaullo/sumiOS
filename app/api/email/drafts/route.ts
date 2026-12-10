import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import { deleteGmailDraft, upsertGmailDraft } from "@/lib/email/google";
import {
  deleteDraftOrScheduledInDb,
  ensureEmailAccountInDb,
  listDraftsFromDb,
  saveScheduledOrDraftEmailInDb,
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

export async function GET() {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ drafts: [] });
    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    const drafts = dbAcc?.accountId ? await listDraftsFromDb(dbAcc.accountId) : [];
    return NextResponse.json({ drafts });
  } catch (err: any) {
    return NextResponse.json({ drafts: [], error: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });

    const body = await req.json();
    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    let gmailDraftId: string | undefined = body.gmailDraftId;

    if (acc.provider === "google" && !acc.tokens.accessToken.startsWith("mock_")) {
      try {
        const res = await upsertGmailDraft(toConn(userId, acc), body, gmailDraftId);
        gmailDraftId = res.draftId;
      } catch {}
    }

    let dbDraftId = body.draftId as string | undefined;
    if (dbAcc?.accountId) {
      const savedId = await saveScheduledOrDraftEmailInDb(dbAcc.accountId, dbAcc.organizationId, {
        id: dbDraftId,
        externalMessageId: gmailDraftId,
        senderEmail: acc.email,
        to: body.to || "",
        cc: body.cc || "",
        bcc: body.bcc || "",
        subject: body.subject || "",
        body: body.body || "",
        bodyHtml: body.bodyHtml,
        isDraft: true,
        threadExternalId: body.threadId,
        inReplyTo: body.inReplyTo,
        referencesHeader: body.referencesHeader,
      });
      if (savedId) dbDraftId = savedId;
    }

    return NextResponse.json({ success: true, draftId: dbDraftId, gmailDraftId });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro ao salvar rascunho" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const userId = auth.ctx.userId;
    const acc = await getActiveAccount(userId);
    if (!acc) return NextResponse.json({ error: "Conta não conectada" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const draftId = searchParams.get("draftId");
    const gmailDraftId = searchParams.get("gmailDraftId");

    if (gmailDraftId && acc.provider === "google" && !acc.tokens.accessToken.startsWith("mock_")) {
      await deleteGmailDraft(toConn(userId, acc), gmailDraftId).catch(() => {});
    }
    if (draftId) {
      await deleteDraftOrScheduledInDb(draftId);
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
