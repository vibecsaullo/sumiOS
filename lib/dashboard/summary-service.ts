import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveClientOrgContext } from "@/lib/clients/repository";
import { mapProjectRow, ProjectDto } from "@/lib/projects/repository";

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
    ownerId?: string; // "all" or uuid
    customStart?: string;
    customEnd?: string;
  } = {}
) {
  const ctx = await resolveClientOrgContext(rawUserId);
  const admin = createSupabaseAdminClient();
  const now = new Date();
  const currentYearMonth = now.toISOString().slice(0, 7);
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

  // Janela do mês selecionado e mês anterior
  const [yNum, mNum] = targetMonth.split("-").map(Number);
  const monthStartIso = new Date(Date.UTC(yNum, mNum - 1, 1, 0, 0, 0)).toISOString();
  const monthEndIso = new Date(Date.UTC(yNum, mNum, 0, 23, 59, 59, 999)).toISOString();
  const prevMonthDate = new Date(Date.UTC(yNum, mNum - 2, 1));
  const prevYearMonth = prevMonthDate.toISOString().slice(0, 7);
  const prevMonthStartIso = new Date(
    Date.UTC(prevMonthDate.getUTCFullYear(), prevMonthDate.getUTCMonth(), 1, 0, 0, 0)
  ).toISOString();
  const prevMonthEndIso = new Date(
    Date.UTC(prevMonthDate.getUTCFullYear(), prevMonthDate.getUTCMonth() + 1, 0, 23, 59, 59, 999)
  ).toISOString();

  const todayYmd = now.toISOString().slice(0, 10);
  const todayStartIso = `${todayYmd}T00:00:00.000Z`;
  const todayEndIso = `${todayYmd}T23:59:59.999Z`;

  // Queries paralelas otimizadas (SSOT)
  const [
    membersRes,
    dealsRes,
    leadsRes,
    leadColsRes,
    goalRes,
    billingRes,
    projectsRes,
    tasksRes,
    calendarRes,
    wppChatsRes,
    emailThreadsRes,
  ] = await Promise.all([
    admin
      .from("organization_members")
      .select("user_id, full_name, role")
      .eq("organization_id", orgId),
    admin
      .from("crm_deals")
      .select("id, lead_id, owner_id, title, amount_cents, stage_name, stage_probability, status, won_at, created_at, updated_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    admin
      .from("leads")
      .select("id, title, client_name, value, column_id, source, owner_id, first_contact_at, won_at, lost_at, created_at, updated_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    admin
      .from("lead_columns")
      .select("id, title, dot_color, sort_order")
      .eq("organization_id", orgId)
      .order("sort_order", { ascending: true }),
    admin
      .from("monthly_goals")
      .select("id, target_cents, year_month, owner_id")
      .eq("organization_id", orgId)
      .eq("year_month", targetMonth),
    admin
      .from("project_billing_items")
      .select("id, project_id, kind, title, amount_cents, due_date, status")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .gte("due_date", `${targetMonth}-01`)
      .lte("due_date", `${targetMonth}-31`),
    admin
      .from("projects")
      .select("*")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .is("archived_at", null),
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

  // 2. Financeiro (Pulso do Mês)
  const deals = (dealsRes.data || []).filter((d: any) =>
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
    goalRows.find((g: any) => !g.owner_id) ||
    goalRows[0];
  const monthlyGoalCents = Number(matchingGoal?.target_cents || 0);

  const receivablesThisMonthCents = (billingRes.data || [])
    .filter(
      (b: any) =>
        b.kind !== "direct_cost" && (b.status === "pending" || b.status === "overdue")
    )
    .reduce((s: number, b: any) => s + Number(b.amount_cents || 0), 0);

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
    const startD = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
    periodStartMs = startD.getTime();
    prevStartMs = periodStartMs - days * 86400000;
    prevEndMs = periodStartMs - 1;
  } else if (period === "custom" && params.customStart && params.customEnd) {
    periodStartMs = new Date(`${params.customStart}T00:00:00`).getTime();
    periodEndMs = new Date(`${params.customEnd}T23:59:59`).getTime();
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
    cols.find((c: any) => c.id === "fechou" || /fechad|ganh/i.test(c.title || "")) ||
    cols[cols.length - 1];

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

  return {
    ok: true,
    status: 200,
    members: (membersRes.data || []).map((m: any) => ({
      id: m.user_id,
      name: m.full_name || "Membro",
      role: m.role || "member",
    })),
    agenda: {
      remainingCount: pendingCal.length,
      events: mappedAgenda,
    },
    finance: {
      targetMonth,
      prevMonth: prevYearMonth,
      closedRevenueCents,
      prevClosedRevenueCents,
      closedDelta: formatSafeDelta(closedRevenueCents, prevClosedRevenueCents),
      monthlyGoalCents,
      openPipelineCents,
      weightedForecastCents,
      receivablesThisMonthCents,
    },
    leadsFunnel: {
      period,
      totalInPeriod,
      newLeadsDelta: formatSafeDelta(totalInPeriod, prevLeadsCount),
      closedCount,
      conversionPct,
      stages,
      topChannels,
      bottlenecks: {
        noFirstContactCount,
        stalledHotCount,
      },
    },
    attentionBox: {
      whatsapp: {
        unreadChatsCount: wppList.length,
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
    .eq("year_month", input.yearMonth);

  existingQuery = ownerId ? existingQuery.eq("owner_id", ownerId) : existingQuery.is("owner_id", null);
  const { data: existing } = await existingQuery.maybeSingle();

  if (existing?.id) {
    const { error } = await admin
      .from("monthly_goals")
      .update({ target_cents: targetCents, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) return { ok: false, status: 500, error: error.message };
  } else {
    const { error } = await admin.from("monthly_goals").insert({
      organization_id: ctx.organizationId,
      year_month: input.yearMonth,
      owner_id: ownerId,
      target_cents: targetCents,
    });
    if (error) return { ok: false, status: 500, error: error.message };
  }

  return { ok: true, status: 200, yearMonth: input.yearMonth, targetCents };
}
