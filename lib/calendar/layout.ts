import type {
  AvailabilityRule,
  CalendarEvent,
  CalendarViewMode,
  PositionedCalendarEvent,
} from "@/components/calendario/types";

export const CALENDAR_START_HOUR = 7;
export const CALENDAR_END_HOUR = 21;
export const HOUR_HEIGHT_PX = 64;

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getEventLocalRange(ev: CalendarEvent): { start: Date; end: Date } {
  if (ev.start_at && ev.end_at) {
    const s = new Date(ev.start_at);
    const e = new Date(ev.end_at);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      return { start: s, end: e };
    }
  }
  const dateStr = ev.date || toLocalDateKey(new Date());
  const timeStr = ev.time || "09:00";
  const s = new Date(`${dateStr}T${timeStr}:00`);
  const safeStart = Number.isNaN(s.getTime()) ? new Date() : s;
  const e = new Date(safeStart.getTime() + 60 * 60 * 1000);
  return { start: safeStart, end: e };
}

export function getVisibleWindowBounds(
  anchorDate: Date,
  viewMode: CalendarViewMode
): {
  startUtc: string;
  endUtc: string;
  days: Date[];
  titleLabel: string;
} {
  const base = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate()
  );

  if (viewMode === "day") {
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0);
    const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59, 59, 999);
    const label = new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(base);
    return {
      startUtc: start.toISOString(),
      endUtc: end.toISOString(),
      days: [base],
      titleLabel: label,
    };
  }

  if (viewMode === "week") {
    const dayOfWeek = base.getDay(); // 0=Dom
    const weekStart = new Date(base);
    weekStart.setDate(base.getDate() - dayOfWeek);
    weekStart.setHours(0, 0, 0, 0);

    const days: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      days.push(d);
    }
    const weekEnd = new Date(days[6]);
    weekEnd.setHours(23, 59, 59, 999);

    const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" });
    const titleLabel = `${fmt.format(days[0])} – ${fmt.format(days[6])} ${days[6].getFullYear()}`;
    return {
      startUtc: weekStart.toISOString(),
      endUtc: weekEnd.toISOString(),
      days,
      titleLabel,
    };
  }

  // Month
  const monthStart = new Date(base.getFullYear(), base.getMonth(), 1, 0, 0, 0, 0);
  const monthEnd = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 59, 999);
  const gridStart = new Date(monthStart);
  gridStart.setDate(monthStart.getDate() - monthStart.getDay());
  gridStart.setHours(0, 0, 0, 0);

  const gridEnd = new Date(monthEnd);
  gridEnd.setDate(monthEnd.getDate() + (6 - monthEnd.getDay()));
  gridEnd.setHours(23, 59, 59, 999);

  const days: Date[] = [];
  const cursor = new Date(gridStart);
  while (cursor <= gridEnd) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const label = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(monthStart);

  return {
    startUtc: gridStart.toISOString(),
    endUtc: gridEnd.toISOString(),
    days,
    titleLabel: label,
  };
}

/**
 * Algoritmo de Colisão Visual (Sweep-line + Clusters de Sobreposição):
 * Agrupa eventos sobrepostos e divide a largura da coluna proporcionalmente
 * para que nenhum card fique escondido atrás de outro.
 */
export function computeCollisionLayout(
  events: CalendarEvent[],
  dayDate: Date,
  hourHeightPx = HOUR_HEIGHT_PX,
  startHour = CALENDAR_START_HOUR,
  endHour = CALENDAR_END_HOUR
): PositionedCalendarEvent[] {
  const dayStart = new Date(
    dayDate.getFullYear(),
    dayDate.getMonth(),
    dayDate.getDate(),
    startHour,
    0,
    0,
    0
  );
  const dayEnd = new Date(
    dayDate.getFullYear(),
    dayDate.getMonth(),
    dayDate.getDate(),
    endHour,
    0,
    0,
    0
  );
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayEnd.getTime();

  const items = events
    .map((ev) => {
      const { start, end } = getEventLocalRange(ev);
      const sMs = Math.max(start.getTime(), dayStartMs);
      const eMs = Math.min(end.getTime(), dayEndMs);
      if (eMs <= dayStartMs || sMs >= dayEndMs || sMs >= eMs) return null;

      const startMinutes = (sMs - dayStartMs) / 60000;
      const durationMinutes = Math.max(20, (eMs - sMs) / 60000);
      return {
        event: ev,
        startMs: sMs,
        endMs: eMs,
        topPx: (startMinutes / 60) * hourHeightPx,
        heightPx: Math.max(26, (durationMinutes / 60) * hourHeightPx),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs);

  if (items.length === 0) return [];

  // Agrupar em clusters conectados de sobreposição
  const clusters: (typeof items)[] = [];
  let currentCluster: typeof items = [];
  let clusterMaxEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMs < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMs);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMs;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedCalendarEvent[] = [];

  for (const cluster of clusters) {
    const colEndTimes: number[] = [];
    const assignments: { item: (typeof items)[number]; col: number }[] = [];

    for (const item of cluster) {
      let assignedCol = -1;
      for (let c = 0; c < colEndTimes.length; c++) {
        if (colEndTimes[c] <= item.startMs) {
          assignedCol = c;
          colEndTimes[c] = item.endMs;
          break;
        }
      }
      if (assignedCol === -1) {
        assignedCol = colEndTimes.length;
        colEndTimes.push(item.endMs);
      }
      assignments.push({ item, col: assignedCol });
    }

    const totalColumns = Math.max(1, colEndTimes.length);
    for (const a of assignments) {
      positioned.push({
        ...a.item,
        columnIndex: a.col,
        totalColumns,
      });
    }
  }

  return positioned;
}

export function isHourOutsideAvailability(
  dayOfWeek: number,
  hour: number,
  rules: AvailabilityRule[]
): boolean {
  if (!rules || rules.length === 0) {
    // Padrão visual discreto: Seg-Sex 08:00-18:00, Sáb/Dom fora de expediente
    if (dayOfWeek === 0 || dayOfWeek === 6) return true;
    return hour < 8 || hour >= 18;
  }
  const rule = rules.find((r) => r.day_of_week === dayOfWeek);
  if (!rule || !rule.active) return true;
  const [sh] = rule.start_time.split(":").map(Number);
  const [eh] = rule.end_time.split(":").map(Number);
  return hour < (sh || 0) || hour >= (eh || 24);
}
