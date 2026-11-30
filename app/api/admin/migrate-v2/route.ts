import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/supabase/org";
import { rollbackMigrationRun, runFullV2Migration } from "@/lib/migration/v2-migrator";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOrgContext(["owner", "admin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const { data, error } = await ctx.admin
    .from("migration_runs")
    .select("id, migration_name, status, reconciliation_report, created_at, completed_at, rolled_back_at")
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) {
    return NextResponse.json({ ready: false, runs: [], error: error.message });
  }

  return NextResponse.json({ ready: true, runs: data || [] });
}

export async function POST(request: Request) {
  const auth = await requireOrgContext(["owner"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { ctx } = auth;

  const body = await request.json().catch(() => ({}));

  if (body.action === "rollback" && body.runId) {
    const rb = await rollbackMigrationRun(ctx.admin, String(body.runId));
    return NextResponse.json(rb, { status: rb.ok ? 200 : 500 });
  }

  const res = await runFullV2Migration(ctx.admin, ctx.userId);
  return NextResponse.json(res, { status: res.ok ? 200 : 500 });
}
