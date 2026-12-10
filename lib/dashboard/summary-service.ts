import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";
import { mapProjectRow, ProjectDto } from "@/lib/projects/repository";
import {
  APP_TIMEZONE,
  formatYmdInTz,
  formatYmInTz,
  getTodayYmdInTz,
  shiftYmdDays,
} from "@/lib/date/timezone";

export function formatSafeDelta(current: number, previous: number): {
  pct: number | null;
  label: string;
  isNew: boolean;
} {
  if (previous <= 0) {
    if (current > 0) return { pct: null, label: "Novo", isNew: true };
    return { pct: 0, label: "—", isNew: false };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  const sign = pct > 0 ? "+" : "";
  return { pct, label: `${sign}${pct}%`, isNew: false };
}

export async function getDashboardSummaryInDb(
  rawUserId: string,
  params: {
    period?: "7d" | "15d" | "30d" | "month" | "all" | "custom";
    month?: string; // YYYY-MM
    financeMode?: "month" | "6m";
    ownerId?: string; // "all" or uuid
    customStart?: string;
    customEnd?: string;
  } = {}
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  const now = new Date();
  const todayYmd = getTodayYmdInTz();
  const currentYearMonth = todayYmd.slice(0, 7);
  const targetMonth =
    params.month && /^\d{4}-\d{2}$/.test(params.month) && params.month <= currentYearMonth
      ? params.month
      : currentYearMonth;

  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }

  const orgId = ctx.organizationId;
  const ownerFilter =
    params.ownerId && params.ownerId !== "all" && /^[0-9a-f-]{36}$/i.test(params.ownerId)
      ? params.ownerId
      : null;

  // Janela do mês selecionado e mês anterior em America/Sao_Paulo (-03:00)
  const [yNum, mNum] = targetMonth.split("-").map(Number);
  const lastDayOfMonth = new Date(Date.UTC(yNum, mNum, 0)).getUTCDate();
  const monthStartIso = new Date(
    `${targetMonth}-01T00:00:00.000-03:00`
  ).toISOString();
  const monthEndIso = new Date(
    `${targetMonth}-${String(lastDayOfMonth).padStart(2, "0")}T23:59:59.999-03:00`
  ).toISOString();
  const prevMonthDate = new Date(Date.UTC(yNum, mNum - 2, 1));
  const prevYearMonth = prevMonthDate.toISOString().slice(0, 7);
  const prevLastDay = new Date(
    Date.UTC(prevMonthDate.getUTCFullYear(), prevMonthDate.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const prevMonthStartIso = new Date(
    `${prevYearMonth}-01T00:00:00.000-03:00`
  ).toISOString();
  const prevMonthEndIso = new Date(
    `${prevYearMonth}-${String(prevLastDay).padStart(2, "0")}T23:59:59.999-03:00`
  ).toISOString();

  const todayStartIso = new Date(`${todayYmd}T00:00:00.000-03:00`).toISOString();
  const todayEndIso = new Date(`${todayYmd}T23:59:59.999-03:00`).toISOString();

  // Queries paralelas otimizadas (SSOT + RPC consolidada get_dashboard_bundle)
  const [
    membersRes,
    bundleRes,
    billingRes,
    invoicesRes,
    projectsRes,
    tasksRes,
    calendarRes,
    wppChatsRes,
    emailThreadsRes,
  ] = await Promise.all([
    admin
      .from("organization_members")
      .select("user_id, role, status")
      .eq("organization_id", orgId),
    admin.rpc("get_dashboard_bundle", {
      p_org_id: orgId,
      p_owner_id: ownerFilter,
      p_target_month: targetMonth,
    }),
    admin
      .from("project_billing_items")
      .select("id, project_id, kind, title, amount_cents, due_date, status")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .gte("due_date", `${targetMonth}-01`)
      .lte("due_date", `${targetMonth}-31`),
    admin
      .from("invoices")
      .select("id, title, client_name, amount, status, due_date, received_at, kind")
      .eq("organization_id", orgId),
    admin
      .from("projects")
      .select("id, organization_id, title, client_name, client_id, column_id, stage_id, project_type, status, priority, start_date, due_date, amount, paid_amount, payment_status, total_cents, owner_id, created_at, updated_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .limit(100),
    admin
      .from("project_tasks")
      .select("id, project_id, title, assignee_id, status, priority, due_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .not("status", "in", '("done","cancelled")'),
    admin
      .from("calendar_events")
      .select("id, title, client_name, start_at, end_at, event_date, event_time, kind, status, completed, owner_id, project_id, lead_id")
      .eq("organization_id", orgId)
      .gte("start_at", todayStartIso)
      .lte("start_at", todayEndIso)
      .not("status", "in", '("cancelled","no_show")')
      .order("start_at", { ascending: true }),
    admin
      .from("whatsapp_chats")
      .select("id, chat_jid, contact_name, unread_count, last_message_at, owner_id")
      .eq("organization_id", orgId)
      .gt("unread_count", 0)
      .order("last_message_at", { ascending: true })
      .limit(50),
    admin
      .from("email_threads")
      .select("id, subject, snippet, is_unread, follow_up_if_no_reply_at, snoozed_until, folder, owner_id, last_message_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .limit(100),
  ]);

  const bundleData = (bundleRes?.data && typeof bundleRes.data === "object" ? bundleRes.data : {}) as {
    deals?: any[];
    leads?: any[];
    lead_columns?: any[];
    monthly_goals?: any[];
  };
  const dealsRes = { data: Array.isArray(bundleData.deals) ? bundleData.deals : [] };
  const leadsRes = { data: Array.isArray(bundleData.leads) ? bundleData.leads : [] };
  const leadColsRes = { data: Array.isArray(bundleData.lead_columns) ? bundleData.lead_columns : [] };
  const goalRes = { data: Array.isArray(bundleData.monthly_goals) ? bundleData.monthly_goals : [] };

  // 1. Agenda do Dia
  const calEvents = (calendarRes.data || []).filter((ev: any) =>
    ownerFilter ? ev.owner_id === ownerFilter : true
  );
  const pendingCal = calEvents.filter((ev: any) => !ev.completed && ev.status !== "completed");
  const nowMs = now.getTime();
  const mappedAgenda = calEvents.map((ev: any) => {
    const startMs = new Date(ev.start_at).getTime();
    const endMs = new Date(ev.end_at || ev.start_at).getTime();
    let dynamicStatus: "completed" | "now" | "upcoming" | "overdue" = "upcoming";
    if (ev.completed || ev.status === "completed") dynamicStatus = "completed";
    else if (nowMs >= startMs && nowMs <= endMs) dynamicStatus = "now";
    else if (nowMs > endMs) dynamicStatus = "overdue";
    return {
      id: ev.id,
      title: ev.title,
      clientName: ev.client_name || "",
      startAt: ev.start_at,
      endAt: ev.end_at,
      time: ev.event_time || "",
      kind: ev.kind || "appointment",
      status: ev.status || "scheduled",
      completed: Boolean(ev.completed),
      dynamicStatus,
      projectId: ev.project_id || null,
      leadId: ev.lead_id || null,
    };
  });

  // 2. Financeiro (Pulso do Mês) — Unifica crm_deals + leads (mesma regra dos Relatórios)
  const colsForDeals = leadColsRes.data || [];
  const colMapForDeals = new Map<string, any>(colsForDeals.map((c: any) => [c.id, c]));
  const closedColForDeals =
    colsForDeals.find((c: any) => c.id === "fechou" || /fech|ganh/i.test(c.title || "")) || null;
  const lostColForDeals = colsForDeals.find((c: any) =>
    /perd|descart/i.test(c.title || "")
  );

  const stageProb = (title: string, rawProb?: number | null): number => {
    if (typeof rawProb === "number" && Number.isFinite(rawProb) && rawProb > 0) {
      return rawProb > 1 ? rawProb / 100 : rawProb;
    }
    const s = (title || "").toLowerCase();
    if (s.includes("fech") || s.includes("ganh")) return 0.9;
    if (s.includes("negoc")) return 0.75;
    if (s.includes("propost")) return 0.6;
    if (s.includes("qualif")) return 0.45;
    if (s.includes("contat") || s.includes("convers")) return 0.25;
    return 0.35;
  };

  const explicitDeals = dealsRes.data || [];
  const leadsWithDeal = new Set(explicitDeals.map((d: any) => d.lead_id).filter(Boolean));
  const leadMap = new Map<string, any>();
  for (const l of leadsRes.data || []) leadMap.set(l.id, l);

  const syntheticDeals = (leadsRes.data || [])
    .filter((l: any) => !leadsWithDeal.has(l.id))
    .map((l: any) => {
      const col = colMapForDeals.get(l.column_id);
      const colTitleLower = (col?.title || "").toLowerCase();
      const isNurtureOrOpenStage =
        colTitleLower.includes("nutri") ||
        colTitleLower.includes("prospec") ||
        colTitleLower.includes("convers") ||
        colTitleLower.includes("demo") ||
        colTitleLower.includes("propost") ||
        colTitleLower.includes("reuni");
      const isLost =
        Boolean(l.lost_at) ||
        l.lead_status === "descartado" ||
        (lostColForDeals && l.column_id === lostColForDeals.id);
      const isWon =
        !isLost &&
        !isNurtureOrOpenStage &&
        (Boolean(l.won_at) ||
          (closedColForDeals && l.column_id === closedColForDeals.id) ||
          l.column_id === "fechou");
      const status: "open" | "won" | "lost" = isWon ? "won" : isLost ? "lost" : "open";
      const stageName = col?.title || "Chegou";
      const amountCents =
        typeof l.amount_cents === "number" && Number.isFinite(l.amount_cents)
          ? l.amount_cents
          : Math.round(Number(l.value || 0) * 100);
      return {
        id: `lead-deal-${l.id}`,
        lead_id: l.id,
        owner_id: l.owner_id || l.assigned_to || null,
        title: l.title || l.client_name || "Oportunidade",
        stage_name: stageName,
        stage_probability: stageProb(stageName, col?.stage_probability),
        status,
        amount_cents: amountCents,
        won_at: isWon ? l.won_at || l.updated_at || l.created_at : null,
        lost_at: isLost ? l.lost_at || l.discarded_at || l.updated_at || l.created_at : null,
        created_at: l.created_at,
        updated_at: l.updated_at,
      };
    });

  const allUnifiedDeals = [
    ...explicitDeals.map((d: any) => {
      const ld = d.lead_id ? leadMap.get(d.lead_id) : null;
      return {
        ...d,
        owner_id: d.owner_id || ld?.owner_id || ld?.assigned_to || null,
        stage_probability: stageProb(d.stage_name, d.stage_probability),
      };
    }),
    ...syntheticDeals,
  ];

  const deals = allUnifiedDeals.filter((d: any) =>
    ownerFilter ? d.owner_id === ownerFilter : true
  );
  const wonInMonth = deals.filter(
    (d: any) => d.status === "won" && d.won_at && d.won_at >= monthStartIso && d.won_at <= monthEndIso
  );
  const wonInPrevMonth = deals.filter(
    (d: any) =>
      d.status === "won" && d.won_at && d.won_at >= prevMonthStartIso && d.won_at <= prevMonthEndIso
  );
  const closedRevenueCents = wonInMonth.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0);
  const prevClosedRevenueCents = wonInPrevMonth.reduce(
    (s: number, d: any) => s + Number(d.amount_cents || 0),
    0
  );

  const openDeals = deals.filter((d: any) => d.status === "open");
  const openPipelineCents = openDeals.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0);
  const weightedForecastCents = Math.round(
    openDeals.reduce(
      (s: number, d: any) =>
        s + Number(d.amount_cents || 0) * Number(d.stage_probability ?? 0.35),
      0
    )
  );

  const goalRows = goalRes.data || [];
  const matchingGoal =
    (ownerFilter ? goalRows.find((g: any) => g.owner_id === ownerFilter) : null) ||
    goalRows.find((g: any) => !g.owner_id && !g.pipeline_id) ||
    goalRows.find((g: any) => !g.owner_id) ||
    goalRows[0];
  const monthlyGoalCents = Number(matchingGoal?.target_amount_cents || 0);

  const billingReceivables = (billingRes.data || [])
    .filter(
      (b: any) =>
        b.kind !== "direct_cost" && (b.status === "pending" || b.status === "overdue")
    )
    .map((b: any) => ({
      id: b.id,
      title: b.title,
      amountCents: Number(b.amount_cents || 0),
      dueDate: b.due_date,
      isOverdue: b.status === "overdue" || Boolean(b.due_date && b.due_date < todayYmd),
      href: "/estudio",
    }));

  const invoiceReceivables = (invoicesRes.data || [])
    .filter((inv: any) => {
      const dStr = (inv.due_date || "").slice(0, 10);
      const inMonth = dStr >= `${targetMonth}-01` && dStr <= `${targetMonth}-31`;
      const isIncome = !inv.kind || inv.kind === "income";
      return isIncome && inMonth && (inv.status === "pendente" || inv.status === "atrasado" || inv.status === "pending" || inv.status === "overdue");
    })
    .map((inv: any) => ({
      id: inv.id,
      title: inv.client_name ? `${inv.client_name} · ${inv.title}` : inv.title,
      amountCents: Math.round(Number(inv.amount || 0) * 100),
      dueDate: inv.due_date,
      isOverdue:
        inv.status === "atrasado" ||
        inv.status === "overdue" ||
        Boolean(inv.due_date && inv.due_date < todayYmd),
      href: "/financeiro",
    }));

  // Entradas confirmadas de invoices (recebidas/pagas) + projetos marcados como pagos no Estúdio
  const paidProjectEntries = (projectsRes.data || [])
    .filter((p: any) => (ownerFilter ? p.owner_id === ownerFilter : true))
    .filter((p: any) => p.payment_status === "pago" || Number(p.paid_amount || 0) > 0)
    .map((p: any) => {
      const totalCents = Number(p.total_cents || 0) > 0
        ? Number(p.total_cents)
        : Math.round(Number(p.amount || 0) * 100);
      const paidCents = Math.round(Number(p.paid_amount || 0) * 100);
      const amountCents = p.payment_status === "pago" ? Math.max(totalCents, paidCents) : paidCents;
      const rawDate = p.updated_at || p.due_date || p.created_at || "";
      const dateStr = rawDate.length > 10 ? formatYmdInTz(rawDate) : rawDate.slice(0, 10);
      return {
        id: `proj-${p.id}`,
        amountCents,
        dateStr,
      };
    })
    .filter((e: any) => e.amountCents > 0 && e.dateStr);

  const tableReceivedInvoices = (invoicesRes.data || [])
    .filter((inv: any) => {
      const isIncome = !inv.kind || inv.kind === "income";
      return isIncome && (inv.status === "received" || inv.status === "pago" || inv.status === "paid");
    })
    .map((inv: any) => ({
      id: inv.id,
      amountCents: Math.round(Number(inv.amount || 0) * 100),
      dateStr: ((inv.received_at || inv.due_date || "") as string).slice(0, 10),
    }));

  const receivedInvoices = [...tableReceivedInvoices, ...paidProjectEntries];

  const receivedInvoicesInMonthCents = receivedInvoices
    .filter((inv: any) => inv.dateStr.startsWith(targetMonth))
    .reduce((s: number, inv: any) => s + inv.amountCents, 0);
  const monthReceivedCents =
    receivedInvoicesInMonthCents > 0 ? receivedInvoicesInMonthCents : closedRevenueCents;

  const receivableItems = [...billingReceivables, ...invoiceReceivables];
  const receivablesThisMonthCents = receivableItems.reduce(
    (s: number, b) => s + b.amountCents,
    0
  );
  const receivablesCount = receivableItems.length;
  const receivablesOverdueCount = receivableItems.filter((b) => b.isOverdue).length;

  const openDealsTop = [...openDeals]
    .sort((a: any, b: any) => Number(b.amount_cents || 0) - Number(a.amount_cents || 0))
    .slice(0, 30)
    .map((d: any) => {
      const ld = d.lead_id ? leadMap.get(d.lead_id) : null;
      return {
        id: d.id,
        leadId: d.lead_id || null,
        title: d.title,
        clientName: ld?.client_name || d.title,
        companyName: ld?.title || d.stage_name || "Negócio aberto",
        amountCents: Number(d.amount_cents || 0),
      };
    });

  const recentClosings = [
    ...wonInMonth.map((d: any) => {
      const ld = d.lead_id ? leadMap.get(d.lead_id) : null;
      return {
        id: d.id,
        name: ld?.client_name || d.title,
        subtitle: d.title,
        amountCents: Number(d.amount_cents || 0),
        href: d.lead_id ? `/leads?leadId=${d.lead_id}` : "/leads",
      };
    }),
    ...receivableItems.map((b) => ({
      id: b.id,
      name: b.title,
      subtitle: b.dueDate ? `Venc. ${b.dueDate}` : "Parcela a receber",
      amountCents: b.amountCents,
      href: b.href,
    })),
  ].slice(0, 6);

  // Série para o gráfico Resumo do mês (modo mensal em 6 janelas de 5 dias, ou 6 meses)
  const financeMode = params.financeMode === "6m" ? "6m" : "month";
  const financeSeries: Array<{
    key: string;
    label: string;
    wonCents: number;
    wonCount: number;
    lostCents: number;
    lostCount: number;
  }> = [];

  if (financeMode === "6m") {
    for (let i = 5; i >= 0; i -= 1) {
      const dt = new Date(Date.UTC(yNum, mNum - 1 - i, 1));
      const ym = dt.toISOString().slice(0, 7);
      const mLabel = `${String(dt.getUTCMonth() + 1).padStart(2, "0")}/${String(dt.getUTCFullYear()).slice(-2)}`;
      const mWon = deals.filter((d: any) => d.status === "won" && d.won_at && formatYmInTz(d.won_at) === ym);
      const mInv = receivedInvoices.filter((inv: any) => inv.dateStr.startsWith(ym));
      const mLost = deals.filter((d: any) => d.status === "lost" && d.lost_at && formatYmInTz(d.lost_at) === ym);
      financeSeries.push({
        key: ym,
        label: mLabel,
        wonCents:
          mWon.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0) +
          mInv.reduce((s: number, inv: any) => s + inv.amountCents, 0),
        wonCount: mWon.length + mInv.length,
        lostCents: mLost.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0),
        lostCount: mLost.length,
      });
    }
  } else if (targetMonth === currentYearMonth) {
    const [ty, tm, td] = todayYmd.split("-").map(Number);
    for (let offset = 5; offset >= 0; offset -= 1) {
      const dStr = shiftYmdDays(todayYmd, -offset);
      const [, dm, dd] = dStr.split("-");
      const label = `${dd}/${dm}`;
      const bWon = deals.filter(
        (d: any) => d.status === "won" && d.won_at && formatYmdInTz(d.won_at) === dStr
      );
      const bInv = receivedInvoices.filter((inv: any) => inv.dateStr === dStr);
      const bLost = deals.filter(
        (d: any) => d.status === "lost" && d.lost_at && formatYmdInTz(d.lost_at) === dStr
      );
      financeSeries.push({
        key: dStr,
        label,
        wonCents:
          bWon.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0) +
          bInv.reduce((s: number, inv: any) => s + inv.amountCents, 0),
        wonCount: bWon.length + bInv.length,
        lostCents: bLost.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0),
        lostCount: bLost.length,
      });
    }
  } else {
    const daysInMonth = new Date(Date.UTC(yNum, mNum, 0)).getUTCDate();
    const bucketRanges = [
      [1, 5],
      [6, 10],
      [11, 15],
      [16, 20],
      [21, 25],
      [26, daysInMonth],
    ];
    for (const [startD, endD] of bucketRanges) {
      const startStr = `${targetMonth}-${String(startD).padStart(2, "0")}`;
      const endStr = `${targetMonth}-${String(endD).padStart(2, "0")}`;
      const label = `${String(endD).padStart(2, "0")}/${String(mNum).padStart(2, "0")}`;
      const bWon = deals.filter((d: any) => {
        if (d.status !== "won" || !d.won_at) return false;
        const ymd = formatYmdInTz(d.won_at);
        return ymd >= startStr && ymd <= endStr;
      });
      const bInv = receivedInvoices.filter(
        (inv: any) => inv.dateStr >= startStr && inv.dateStr <= endStr
      );
      const bLost = deals.filter((d: any) => {
        if (d.status !== "lost" || !d.lost_at) return false;
        const ymd = formatYmdInTz(d.lost_at);
        return ymd >= startStr && ymd <= endStr;
      });
      financeSeries.push({
        key: startStr,
        label,
        wonCents:
          bWon.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0) +
          bInv.reduce((s: number, inv: any) => s + inv.amountCents, 0),
        wonCount: bWon.length + bInv.length,
        lostCents: bLost.reduce((s: number, d: any) => s + Number(d.amount_cents || 0), 0),
        lostCount: bLost.length,
      });
    }
  }

  // 3. Leads & Funil
  const allLeads = (leadsRes.data || []).filter((l: any) =>
    ownerFilter ? l.owner_id === ownerFilter : true
  );
  const period = params.period || "all";
  let periodStartMs = 0;
  let periodEndMs = nowMs;
  let prevStartMs = 0;
  let prevEndMs = 0;

  if (period === "month") {
    periodStartMs = new Date(monthStartIso).getTime();
    periodEndMs = new Date(monthEndIso).getTime();
    prevStartMs = new Date(prevMonthStartIso).getTime();
    prevEndMs = new Date(prevMonthEndIso).getTime();
  } else if (period === "7d" || period === "15d" || period === "30d") {
    const days = period === "7d" ? 7 : period === "15d" ? 15 : 30;
    const startYmd = shiftYmdDays(todayYmd, -(days - 1));
    periodStartMs = new Date(`${startYmd}T00:00:00.000-03:00`).getTime();
    prevStartMs = periodStartMs - days * 86400000;
    prevEndMs = periodStartMs - 1;
  } else if (period === "custom" && params.customStart && params.customEnd) {
    periodStartMs = new Date(`${params.customStart}T00:00:00.000-03:00`).getTime();
    periodEndMs = new Date(`${params.customEnd}T23:59:59.999-03:00`).getTime();
  }

  const leadsInPeriod =
    period === "all"
      ? allLeads
      : allLeads.filter((l: any) => {
          const ms = new Date(l.created_at).getTime();
          return ms >= periodStartMs && ms <= periodEndMs;
        });

  const prevLeadsCount =
    prevStartMs > 0
      ? allLeads.filter((l: any) => {
          const ms = new Date(l.created_at).getTime();
          return ms >= prevStartMs && ms <= prevEndMs;
        }).length
      : 0;

  const cols = leadColsRes.data || [];
  const totalInPeriod = leadsInPeriod.length;
  const closedCol =
    cols.find((c: any) => c.id === "fechou" || /fech|ganh/i.test(c.title || "")) || null;

  const stages = cols.map((c: any) => {
    const stageLeads = leadsInPeriod.filter((l: any) => l.column_id === c.id);
    return {
      id: c.id,
      title: c.title,
      color: c.dot_color || "#6c63ff",
      count: stageLeads.length,
      amountCents: stageLeads.reduce((s: number, l: any) => s + Math.round(Number(l.value || 0) * 100), 0),
      sharePct: totalInPeriod > 0 ? Math.round((stageLeads.length / totalInPeriod) * 100) : 0,
    };
  });

  const closedStage = stages.find((s: any) => s.id === closedCol?.id);
  const closedCount = closedStage ? closedStage.count : 0;
  const conversionPct = totalInPeriod > 0 ? Math.round((closedCount / totalInPeriod) * 100) : 0;

  const channelCounts = new Map<string, number>();
  for (const l of leadsInPeriod) {
    const ch = String(l.source || "Não informado").trim() || "Não informado";
    channelCounts.set(ch, (channelCounts.get(ch) || 0) + 1);
  }
  const topChannels = Array.from(channelCounts.entries())
    .map(([channel, count]) => ({ channel, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const threeDaysAgoMs = nowMs - 3 * 86400000;
  const noFirstContactCount = leadsInPeriod.filter(
    (l: any) => !l.first_contact_at && !l.won_at && !l.lost_at
  ).length;
  const stalledHotCount = leadsInPeriod.filter(
    (l: any) =>
      !l.won_at &&
      !l.lost_at &&
      l.column_id !== closedCol?.id &&
      new Date(l.updated_at || l.created_at).getTime() < threeDaysAgoMs
  ).length;

  // Série temporal de Entrada de Leads (atual vs período anterior)
  const acquisitionSeries: Array<{
    key: string;
    label: string;
    count: number;
    prevCount: number;
    topChannel: string;
  }> = [];

  const getTopChannel = (subset: any[]): string => {
    if (subset.length === 0) return "—";
    const map = new Map<string, number>();
    for (const l of subset) {
      const ch = String(l.source || "Não informado").trim() || "Não informado";
      map.set(ch, (map.get(ch) || 0) + 1);
    }
    let best = "—";
    let bestCount = -1;
    for (const [ch, c] of Array.from(map.entries())) {
      if (c > bestCount) {
        best = ch;
        bestCount = c;
      }
    }
    return best;
  };

  if (period === "all") {
    // Agrupado por mês (últimos 6 meses ou histórico)
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const ym = d.toISOString().slice(0, 7);
      const label = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit" })
        .format(d)
        .replace(".", "");
      const inBucket = leadsInPeriod.filter((l: any) => l.created_at && formatYmInTz(l.created_at) === ym);
      acquisitionSeries.push({
        key: ym,
        label,
        count: inBucket.length,
        prevCount: 0,
        topChannel: getTopChannel(inBucket),
      });
    }
  } else {
    const effectiveStartMs = periodStartMs || nowMs - 29 * 86400000;
    const effectiveEndMs = periodEndMs || nowMs;
    const spanDays = Math.max(1, Math.ceil((effectiveEndMs - effectiveStartMs) / 86400000));

    if (spanDays <= 45) {
      for (let i = 0; i < spanDays; i += 1) {
        const dayStart = effectiveStartMs + i * 86400000;
        const dayEnd = dayStart + 86399999;
        const dt = new Date(dayStart);
        const ymd = formatYmdInTz(dt);
        const [, dm, dd] = ymd.split("-");
        const label = `${dd}/${dm}`;
        const inBucket = leadsInPeriod.filter((l: any) => {
          const ms = new Date(l.created_at).getTime();
          return ms >= dayStart && ms <= dayEnd;
        });
        const prevOffset = spanDays * 86400000;
        const prevInBucket = allLeads.filter((l: any) => {
          const ms = new Date(l.created_at).getTime();
          return ms >= dayStart - prevOffset && ms <= dayEnd - prevOffset;
        });
        acquisitionSeries.push({
          key: ymd,
          label,
          count: inBucket.length,
          prevCount: prevInBucket.length,
          topChannel: getTopChannel(inBucket),
        });
      }
    } else {
      // Agrupamento semanal para períodos personalizados > 45 dias
      const weeks = Math.ceil(spanDays / 7);
      for (let w = 0; w < weeks; w += 1) {
        const wStart = effectiveStartMs + w * 7 * 86400000;
        const wEnd = Math.min(effectiveEndMs, wStart + 7 * 86400000 - 1);
        const dt = new Date(wStart);
        const label = `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
        const inBucket = leadsInPeriod.filter((l: any) => {
          const ms = new Date(l.created_at).getTime();
          return ms >= wStart && ms <= wEnd;
        });
        acquisitionSeries.push({
          key: `w-${w}`,
          label,
          count: inBucket.length,
          prevCount: 0,
          topChannel: getTopChannel(inBucket),
        });
      }
    }
  }

  // 4. Caixa de Atenção
  const wppList = (wppChatsRes.data || []).filter((c: any) =>
    ownerFilter ? c.owner_id === ownerFilter : true
  );
  const oldestWpp = wppList[0] || null;
  const oldestWppWaitMinutes = oldestWpp?.last_message_at
    ? Math.max(0, Math.round((nowMs - new Date(oldestWpp.last_message_at).getTime()) / 60000))
    : 0;

  const emailList = (emailThreadsRes.data || []).filter((t: any) =>
    ownerFilter ? t.owner_id === ownerFilter : true
  );
  const unreadInboxEmails = emailList.filter((t: any) => t.is_unread && t.folder === "inbox");
  const followUpDueEmails = emailList.filter(
    (t: any) => t.follow_up_if_no_reply_at && new Date(t.follow_up_if_no_reply_at).getTime() <= nowMs
  );
  const snoozeWokenToday = emailList.filter(
    (t: any) => t.snoozed_until && t.snoozed_until.slice(0, 10) === todayYmd
  );

  const pendingTasks = (tasksRes.data || []).filter((t: any) =>
    ownerFilter ? t.assignee_id === ownerFilter : true
  );
  const dueOrOverdueTasks = pendingTasks
    .filter((t: any) => t.due_at && t.due_at.slice(0, 10) <= todayYmd)
    .sort((a: any, b: any) => (a.due_at || "").localeCompare(b.due_at || ""))
    .slice(0, 8)
    .map((t: any) => ({
      id: t.id,
      projectId: t.project_id,
      title: t.title,
      dueAt: t.due_at,
      isOverdue: Boolean(t.due_at && t.due_at < now.toISOString()),
    }));

  // 5. Projetos (Saúde das Entregas)
  const rawProjects = (projectsRes.data || []).filter((p: any) =>
    ownerFilter ? p.owner_id === ownerFilter : true
  );
  const mappedProjects: ProjectDto[] = rawProjects.map((p: any) => mapProjectRow(p));
  const healthOrder: Record<string, number> = {
    overdue: 0,
    at_risk: 1,
    waiting_client: 2,
    on_track: 3,
    completed: 4,
  };
  const prioritizedProjects = [...mappedProjects].sort(
    (a, b) => (healthOrder[a.healthStatus] ?? 9) - (healthOrder[b.healthStatus] ?? 9)
  );

  const projectsSummary = {
    activeCount: mappedProjects.filter(
      (p) => p.status !== "completed" && p.status !== "cancelled"
    ).length,
    atRiskOrOverdueCount: mappedProjects.filter(
      (p) => p.healthStatus === "overdue" || p.healthStatus === "at_risk"
    ).length,
    waitingClientCount: mappedProjects.filter((p) => p.healthStatus === "waiting_client").length,
    completedThisMonthCount: mappedProjects.filter(
      (p) =>
        p.status === "completed" &&
        (p.completedAt || p.updatedAt || "").slice(0, 7) === currentYearMonth
    ).length,
    items: prioritizedProjects.slice(0, 8),
  };

  const memberRows = (membersRes.data || []).filter((m: any) => m.status !== "suspended");
  const memberUserIds = memberRows.map((m: any) => m.user_id).filter(Boolean);
  const [memberProfilesRes, pendingInvitesRes] = await Promise.all([
    memberUserIds.length > 0
      ? admin
          .from("profiles")
          .select("id, full_name, avatar_url, email")
          .in("id", memberUserIds)
      : Promise.resolve({ data: [] as any[] }),
    admin
      .from("organization_invites")
      .select("id, email, role, created_at")
      .eq("organization_id", orgId)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);
  const profileById = new Map<string, any>(
    (memberProfilesRes.data || []).map((p: any) => [p.id, p])
  );

  return {
    ok: true,
    status: 200,
    members: memberRows.map((m: any) => {
      const p = profileById.get(m.user_id);
      return {
        id: m.user_id,
        name: p?.full_name || p?.email?.split("@")[0] || "Membro",
        role: m.role || "sales",
        avatarUrl: p?.avatar_url || null,
      };
    }),
    pendingInvites: (pendingInvitesRes.data || []).map((inv: any) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role || "sales",
      createdAt: inv.created_at,
    })),
    agenda: {
      remainingCount: pendingCal.length,
      events: mappedAgenda,
    },
    finance: {
      targetMonth,
      prevMonth: prevYearMonth,
      financeMode,
      closedRevenueCents,
      monthReceivedCents,
      prevClosedRevenueCents,
      closedDelta: formatSafeDelta(closedRevenueCents, prevClosedRevenueCents),
      monthlyGoalCents,
      openPipelineCents,
      weightedForecastCents,
      receivablesThisMonthCents,
      receivablesCount,
      receivablesOverdueCount,
      openDealsTop,
      recentClosings,
      series: financeSeries,
    },
    leadsFunnel: {
      period,
      totalInPeriod,
      newLeadsDelta: formatSafeDelta(totalInPeriod, prevLeadsCount),
      closedCount,
      conversionPct,
      stages,
      acquisitionSeries,
      topChannels,
      bottlenecks: {
        noFirstContactCount,
        stalledHotCount,
      },
    },
    attentionBox: {
      whatsapp: {
        unreadChatsCount: wppList.length,
        totalUnreadMessages: wppList.reduce(
          (s: number, c: any) => s + Number(c.unread_count || 0),
          0
        ),
        oldestChat: oldestWpp
          ? {
              id: oldestWpp.id,
              name: oldestWpp.contact_name || oldestWpp.chat_jid,
              waitMinutes: oldestWppWaitMinutes,
            }
          : null,
      },
      email: {
        unreadInboxCount: unreadInboxEmails.length,
        followUpDueCount: followUpDueEmails.length,
        snoozeWokenCount: snoozeWokenToday.length,
      },
      tasks: dueOrOverdueTasks,
    },
    projectsSummary,
  };
}

export async function saveMonthlyGoalInDb(
  rawUserId: string,
  input: { yearMonth: string; targetCents: number; ownerId?: string | null }
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  if (!admin || !ctx.organizationId) {
    return { ok: false, status: 500, error: "Organização não configurada." };
  }
  if (!/^\d{4}-\d{2}$/.test(input.yearMonth || "")) {
    return { ok: false, status: 400, error: "Competência YYYY-MM inválida." };
  }

  const targetCents = Math.max(0, Math.round(Number(input.targetCents || 0)));
  const ownerId = input.ownerId || null;

  let existingQuery = admin
    .from("monthly_goals")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .eq("year_month", input.yearMonth)
    .eq("pipeline_id", "");

  existingQuery = ownerId ? existingQuery.eq("owner_id", ownerId) : existingQuery.is("owner_id", null);
  const { data: existing } = await existingQuery.maybeSingle();

  if (existing?.id) {
    const { error } = await admin
      .from("monthly_goals")
      .update({ target_amount_cents: targetCents, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) return { ok: false, status: 500, error: error.message };
  } else {
    const { error } = await admin.from("monthly_goals").insert({
      organization_id: ctx.organizationId,
      year_month: input.yearMonth,
      owner_id: ownerId,
      pipeline_id: "",
      target_amount_cents: targetCents,
      updated_at: new Date().toISOString(),
    });
    if (error) return { ok: false, status: 500, error: error.message };
  }

  return { ok: true, status: 200, yearMonth: input.yearMonth, targetCents };
}
