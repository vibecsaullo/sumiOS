import type { OrgContext } from "@/lib/supabase/org";
import { normalizeOrgRole, resolveAllowedModules, ROLE_LABELS } from "@/lib/auth/rbac";

export type TeamPeriod = "today" | "week" | "month" | "custom";

export function resolveTeamPeriodRange(
  period: TeamPeriod = "month",
  customStart?: string,
  customEnd?: string
): { startIso: string; endIso: string; label: string } {
  const now = new Date();
  const todayYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const startOfDay = new Date(`${todayYmd}T00:00:00.000-03:00`);
  const endOfDay = new Date(`${todayYmd}T23:59:59.999-03:00`);

  if (period === "today") {
    return { startIso: startOfDay.toISOString(), endIso: endOfDay.toISOString(), label: "Hoje" };
  }

  if (period === "week") {
    const [yy, mm, dd] = todayYmd.split("-").map(Number);
    const utcDay = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
    const diff = utcDay === 0 ? 6 : utcDay - 1; // Segunda-feira
    const weekStartDate = new Date(Date.UTC(yy, mm - 1, dd - diff));
    const weekStartYmd = weekStartDate.toISOString().slice(0, 10);
    return {
      startIso: new Date(`${weekStartYmd}T00:00:00.000-03:00`).toISOString(),
      endIso: endOfDay.toISOString(),
      label: "Esta semana",
    };
  }

  if (period === "custom" && customStart && customEnd) {
    const s = new Date(`${customStart}T00:00:00.000-03:00`);
    const e = new Date(`${customEnd}T23:59:59.999-03:00`);
    if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
      return {
        startIso: s.toISOString(),
        endIso: e.toISOString(),
        label: `${customStart.split("-").reverse().join("/")} – ${customEnd.split("-").reverse().join("/")}`,
      };
    }
  }

  const monthStartYmd = `${todayYmd.slice(0, 7)}-01`;
  return {
    startIso: new Date(`${monthStartYmd}T00:00:00.000-03:00`).toISOString(),
    endIso: endOfDay.toISOString(),
    label: "Este mês",
  };
}

export async function getTeamOverviewInDb(
  ctx: OrgContext,
  params: { period?: TeamPeriod; customStart?: string; customEnd?: string }
) {
  const orgId = ctx.organizationId;
  const range = resolveTeamPeriodRange(params.period || "month", params.customStart, params.customEnd);

  const [
    membersRes,
    dealsRes,
    leadsRes,
    clientsRes,
    ledgerRes,
    chatsRes,
    messagesRes,
    transfersRes,
    auditRes,
  ] = await Promise.all([
    ctx.admin
      .from("organization_members")
      .select("id, user_id, role, status, allowed_modules, joined_at, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: true }),
    ctx.admin
      .from("crm_deals")
      .select("id, lead_id, owner_id, title, amount_cents, stage_name, status, won_at, created_at, updated_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    ctx.admin
      .from("leads")
      .select("id, title, client_name, value, amount_cents, owner_id, column_id, updated_at, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    ctx.admin
      .from("clients")
      .select("id, name, crm_name, phone, phone_canonical, owner_id, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    ctx.admin
      .from("sales_ledger")
      .select("id, deal_id, contact_id, seller_user_id, amount_cents, closed_at, audit_status, review_note")
      .eq("organization_id", orgId)
      .gte("closed_at", range.startIso)
      .lte("closed_at", range.endIso)
      .order("closed_at", { ascending: false }),
    ctx.admin
      .from("whatsapp_chats")
      .select("id, contact_id, chat_jid, last_message_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    ctx.admin
      .from("whatsapp_messages")
      .select("id, chat_id, sender, sent_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .gte("sent_at", range.startIso)
      .lte("sent_at", range.endIso)
      .order("sent_at", { ascending: true }),
    ctx.admin
      .from("lead_transfer_requests")
      .select("*")
      .eq("organization_id", orgId)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    ctx.admin
      .from("workspace_audit_logs")
      .select("id, actor_user_id, action_type, entity_type, entity_id, new_data, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(120),
  ]);

  const membersRaw = membersRes.data || [];
  const userIds = membersRaw.map((m: any) => m.user_id).filter(Boolean);
  const { data: profilesData } =
    userIds.length > 0
      ? await ctx.admin
          .from("profiles")
          .select("id, full_name, email, phone_canonical, avatar_url")
          .in("id", userIds)
      : { data: [] as any[] };
  const profileMap = new Map<string, any>((profilesData || []).map((p: any) => [p.id, p]));

  const deals = dealsRes.data || [];
  const leads = leadsRes.data || [];
  const clients = clientsRes.data || [];
  const chats = chatsRes.data || [];
  const messages = messagesRes.data || [];
  const auditLogs = auditRes.data || [];
  const pendingTransfers = transfersRes.data || [];

  // Fallback caso sales_ledger ainda não tenha sido aplicada no banco
  const ledgerRows: any[] = !ledgerRes.error
    ? ledgerRes.data || []
    : deals
        .filter(
          (d: any) =>
            d.status === "won" &&
            d.won_at &&
            d.won_at >= range.startIso &&
            d.won_at <= range.endIso
        )
        .map((d: any) => ({
          id: d.id,
          deal_id: d.id,
          contact_id: null,
          seller_user_id: d.owner_id,
          amount_cents: Number(d.amount_cents || 0),
          closed_at: d.won_at,
          audit_status: "verified",
          review_note: null,
        }));

  // Calcular Atendimentos Válidos vs Prospecções Iniciadas por chat + SLA médio de 1ª resposta
  const messagesByChat = new Map<string, Array<{ sender: string; sent_at: string }>>();
  for (const msg of messages) {
    if (!msg.chat_id) continue;
    const arr = messagesByChat.get(msg.chat_id) || [];
    arr.push({ sender: msg.sender, sent_at: msg.sent_at });
    messagesByChat.set(msg.chat_id, arr);
  }

  let validAttendancesTotal = 0;
  let prospectingsTotal = 0;
  const slaMinutesList: number[] = [];

  for (const [, msgs] of Array.from(messagesByChat.entries())) {
    const hasMe = msgs.some((m) => m.sender === "me");
    const hasClient = msgs.some((m) => m.sender === "client");
    if (hasMe && hasClient) {
      validAttendancesTotal += 1;
    } else if (hasMe && !hasClient) {
      prospectingsTotal += 1;
    }

    const firstClient = msgs.find((m) => m.sender === "client");
    if (firstClient) {
      const firstMeReply = msgs.find(
        (m) => m.sender === "me" && m.sent_at >= firstClient.sent_at
      );
      if (firstMeReply) {
        const diffMin =
          (new Date(firstMeReply.sent_at).getTime() -
            new Date(firstClient.sent_at).getTime()) /
          60000;
        if (diffMin >= 0 && diffMin < 1440) {
          slaMinutesList.push(diffMin);
        }
      }
    }
  }

  const avgSlaMinutes =
    slaMinutesList.length > 0
      ? Math.round(slaMinutesList.reduce((a, b) => a + b, 0) / slaMinutesList.length)
      : 0;

  const dealById = new Map<string, any>(deals.map((d: any) => [d.id, d]));
  const clientById = new Map<string, any>(clients.map((c: any) => [c.id, c]));

  const memberStats = membersRaw.map((m: any) => {
    const prof = profileMap.get(m.user_id);
    const role = normalizeOrgRole(m.role);
    const allowedModules = resolveAllowedModules(role, m.allowed_modules);

    const memberDeals = deals.filter((d: any) => d.owner_id === m.user_id);
    const openDeals = memberDeals.filter((d: any) => d.status === "open");
    const memberLeads = leads.filter((l: any) => l.owner_id === m.user_id);
    const walletCount = Math.max(openDeals.length, memberLeads.length);
    const pipelineCents = openDeals.reduce(
      (s: number, d: any) => s + Number(d.amount_cents || 0),
      0
    );

    const memberSales = ledgerRows.filter((s: any) => s.seller_user_id === m.user_id);
    const closedRevenueCents = memberSales.reduce(
      (s: number, row: any) => s + Number(row.amount_cents || 0),
      0
    );
    const closedCount = memberSales.length;

    const totalDealsPeriod = memberDeals.filter(
      (d: any) => d.created_at >= range.startIso && d.created_at <= range.endIso
    ).length;
    const conversionPct =
      totalDealsPeriod > 0
        ? Math.min(100, Math.round((closedCount / totalDealsPeriod) * 100))
        : walletCount > 0 && closedCount > 0
        ? Math.min(100, Math.round((closedCount / (walletCount + closedCount)) * 100))
        : 0;

    // Última atividade no audit log
    const lastLog = auditLogs.find((l: any) => l.actor_user_id === m.user_id);
    const latestDealMoved = memberDeals.sort(
      (a: any, b: any) =>
        new Date(b.updated_at || b.created_at).getTime() -
        new Date(a.updated_at || a.created_at).getTime()
    )[0];

    const lastSeenAt = lastLog?.created_at || m.joined_at || m.created_at;
    const recentActivityLabel = lastLog
      ? `${lastLog.action_type} em ${lastLog.entity_type}`
      : latestDealMoved
      ? `Card: ${latestDealMoved.title}`
      : "Sem atividade recente";

    // Distribuir atendimentos quando owner_id do chat estiver associado via cliente
    const memberClientsCount = clients.filter((c: any) => c.owner_id === m.user_id).length;
    const estimatedShare =
      clients.length > 0 ? memberClientsCount / clients.length : 1 / Math.max(1, membersRaw.length);

    return {
      id: m.id,
      userId: m.user_id,
      name: prof?.full_name || prof?.email?.split("@")[0] || "Membro",
      email: prof?.email || "",
      phoneCanonical: prof?.phone_canonical || null,
      avatarUrl: prof?.avatar_url || null,
      role,
      roleLabel: ROLE_LABELS[role],
      status: m.status || "active",
      allowedModules,
      lastSeenAt,
      recentCardTitle: latestDealMoved?.title || null,
      recentActivityLabel,
      walletCount,
      pipelineCents,
      validAttendances: Math.round(validAttendancesTotal * estimatedShare),
      prospectings: Math.round(prospectingsTotal * estimatedShare),
      closedRevenueCents,
      closedCount,
      conversionPct,
    };
  });

  const totalSalesCents = ledgerRows.reduce(
    (s: number, row: any) => s + Number(row.amount_cents || 0),
    0
  );
  const disputedCount = ledgerRows.filter((r: any) => r.audit_status === "disputed").length;

  const salesExtract = ledgerRows.slice(0, 30).map((row: any) => {
    const deal = dealById.get(row.deal_id);
    const client = row.contact_id ? clientById.get(row.contact_id) : null;
    const sellerProf = row.seller_user_id ? profileMap.get(row.seller_user_id) : null;
    return {
      id: row.id,
      dealId: row.deal_id,
      title: deal?.title || "Negócio fechado",
      clientName: client?.crm_name || client?.name || deal?.title || "Cliente",
      whatsapp: client?.phone || client?.phone_canonical || "—",
      amountCents: Number(row.amount_cents || 0),
      closedAt: row.closed_at,
      auditStatus: row.audit_status || "verified",
      reviewNote: row.review_note || null,
      seller: {
        id: row.seller_user_id,
        name: sellerProf?.full_name || sellerProf?.email?.split("@")[0] || "Sem responsável",
        avatarUrl: sellerProf?.avatar_url || null,
      },
    };
  });

  return {
    periodLabel: range.label,
    kpis: {
      totalSalesCents,
      totalClosedCount: ledgerRows.length,
      validAttendancesTotal,
      prospectingsTotal,
      avgConversionPct:
        memberStats.length > 0
          ? Math.round(
              memberStats.reduce((s, m) => s + m.conversionPct, 0) / memberStats.length
            )
          : 0,
      avgSlaMinutes,
      pendingTransfersCount: pendingTransfers.length,
      disputedSalesCount: disputedCount,
    },
    members: memberStats,
    salesExtract,
    pendingTransfers: pendingTransfers.map((tr: any) => {
      const reqProf = profileMap.get(tr.requested_by);
      const fromProf = tr.from_owner_id ? profileMap.get(tr.from_owner_id) : null;
      const client = tr.client_id ? clientById.get(tr.client_id) : null;
      return {
        ...tr,
        requesterName: reqProf?.full_name || reqProf?.email || "Membro",
        fromOwnerName: fromProf?.full_name || fromProf?.email || "Outro vendedor",
        contactName: client?.crm_name || client?.name || "Contato",
        contactPhone: client?.phone || client?.phone_canonical || "",
      };
    }),
  };
}

export async function getMemberInspectionInDb(ctx: OrgContext, targetUserId: string) {
  const orgId = ctx.organizationId;
  const [memberRes, profileRes, dealsRes, leadsRes, ledgerRes, auditRes] =
    await Promise.all([
      ctx.admin
        .from("organization_members")
        .select("id, user_id, role, status, allowed_modules, joined_at, created_at")
        .eq("organization_id", orgId)
        .eq("user_id", targetUserId)
        .maybeSingle(),
      ctx.admin
        .from("profiles")
        .select("id, full_name, email, phone_canonical, avatar_url, created_at")
        .eq("id", targetUserId)
        .maybeSingle(),
      ctx.admin
        .from("crm_deals")
        .select("id, title, amount_cents, stage_name, status, won_at, created_at, updated_at")
        .eq("organization_id", orgId)
        .eq("owner_id", targetUserId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false }),
      ctx.admin
        .from("leads")
        .select("id, title, client_name, value, column_id, source, created_at, updated_at")
        .eq("organization_id", orgId)
        .eq("owner_id", targetUserId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false }),
      ctx.admin
        .from("sales_ledger")
        .select("id, deal_id, amount_cents, closed_at, audit_status, review_note")
        .eq("organization_id", orgId)
        .eq("seller_user_id", targetUserId)
        .order("closed_at", { ascending: false }),
      ctx.admin
        .from("workspace_audit_logs")
        .select("id, action_type, entity_type, entity_id, old_data, new_data, created_at")
        .eq("organization_id", orgId)
        .eq("actor_user_id", targetUserId)
        .order("created_at", { ascending: false })
        .limit(80),
    ]);

  if (!memberRes.data) return null;

  const role = normalizeOrgRole(memberRes.data.role);
  return {
    member: {
      id: memberRes.data.id,
      userId: memberRes.data.user_id,
      role,
      roleLabel: ROLE_LABELS[role],
      status: memberRes.data.status || "active",
      joinedAt: memberRes.data.joined_at || memberRes.data.created_at,
      allowedModules: resolveAllowedModules(role, memberRes.data.allowed_modules),
      fullName: profileRes.data?.full_name || profileRes.data?.email || "Membro",
      email: profileRes.data?.email || "",
      phoneCanonical: profileRes.data?.phone_canonical || null,
      avatarUrl: profileRes.data?.avatar_url || null,
    },
    wallet: {
      deals: dealsRes.data || [],
      leads: leadsRes.data || [],
    },
    sales: ledgerRes.data || [],
    auditLogs: auditRes.data || [],
  };
}
