import { NextRequest, NextResponse } from "next/server";
import { getActiveAccount } from "@/lib/email/store";
import {
  createGmailLabel,
  deleteGmailLabel,
  listGmailLabels,
  updateGmailLabel,
} from "@/lib/email/google";
import {
  ensureEmailAccountInDb,
  listLabelsFromDb,
  softDeleteLabelInDb,
  upsertLabelsInDb,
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
    if (!acc) return NextResponse.json({ labels: [] });

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (acc.provider === "google" && !acc.tokens.accessToken.startsWith("mock_")) {
      try {
        const gmailLabels = await listGmailLabels(toConn(userId, acc));
        if (dbAcc?.accountId) {
          await upsertLabelsInDb(dbAcc.accountId, dbAcc.organizationId, gmailLabels);
        }
        return NextResponse.json({ labels: gmailLabels });
      } catch {}
    }

    const dbLabels = dbAcc?.accountId ? await listLabelsFromDb(dbAcc.accountId) : [];
    return NextResponse.json({ labels: dbLabels });
  } catch (err: any) {
    return NextResponse.json({ labels: [], error: err?.message }, { status: 500 });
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

    const { name, color } = await req.json();
    const cleanName = String(name || "").trim();
    if (!cleanName) {
      return NextResponse.json({ error: "Nome do marcador é obrigatório" }, { status: 400 });
    }

    let created = {
      id: `lbl-${Date.now()}`,
      externalLabelId: `lbl-${Date.now()}`,
      name: cleanName,
      color: color || "#6c63ff",
      type: "user" as const,
    };

    if (acc.provider === "google" && !acc.tokens.accessToken.startsWith("mock_")) {
      created = await createGmailLabel(toConn(userId, acc), cleanName);
    }

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (dbAcc?.accountId) {
      await upsertLabelsInDb(dbAcc.accountId, dbAcc.organizationId, [created]);
    }

    return NextResponse.json({ success: true, label: created });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro ao criar marcador" }, { status: 500 });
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

    const { labelId, name } = await req.json();
    if (!labelId || !String(name || "").trim()) {
      return NextResponse.json({ error: "labelId e name são obrigatórios" }, { status: 400 });
    }

    if (acc.provider === "google" && !acc.tokens.accessToken.startsWith("mock_")) {
      await updateGmailLabel(toConn(userId, acc), String(labelId), String(name).trim());
    }

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (dbAcc?.accountId) {
      await upsertLabelsInDb(dbAcc.accountId, dbAcc.organizationId, [
        {
          id: String(labelId),
          externalLabelId: String(labelId),
          name: String(name).trim(),
          color: "#6c63ff",
          type: "user",
        },
      ]);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro ao renomear marcador" }, { status: 500 });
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
    const labelId = searchParams.get("labelId");
    if (!labelId) {
      return NextResponse.json({ error: "labelId obrigatório" }, { status: 400 });
    }

    if (acc.provider === "google" && !acc.tokens.accessToken.startsWith("mock_")) {
      await deleteGmailLabel(toConn(userId, acc), labelId);
    }

    const dbAcc = await ensureEmailAccountInDb(userId, acc);
    if (dbAcc?.accountId) {
      await softDeleteLabelInDb(dbAcc.accountId, labelId);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro ao excluir marcador" }, { status: 500 });
  }
}
