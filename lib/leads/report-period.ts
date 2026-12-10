import { APP_TIMEZONE } from "@/lib/date/timezone";

export type ReportPeriodMode = "month" | "last30";
export type ReportConsolidationStatus = "partial" | "closed";

export const DEFAULT_WORKSPACE_TIMEZONE = APP_TIMEZONE;

export function getWorkspaceYearMonth(
  timezone = DEFAULT_WORKSPACE_TIMEZONE,
  now = new Date()
): { year: number; month: number; yearMonth: string } {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
    }).formatToParts(now);

    const year = Number(parts.find((p) => p.type === "year")?.value || now.getFullYear());
    const month1 = Number(parts.find((p) => p.type === "month")?.value || now.getMonth() + 1);
    const month = Math.max(0, Math.min(11, month1 - 1));
    return {
      year,
      month,
      yearMonth: `${year}-${String(month + 1).padStart(2, "0")}`,
    };
  } catch {
    const year = now.getFullYear();
    const month = now.getMonth();
    return {
      year,
      month,
      yearMonth: `${year}-${String(month + 1).padStart(2, "0")}`,
    };
  }
}

export function isFutureYearMonth(
  year: number,
  month: number,
  timezone = DEFAULT_WORKSPACE_TIMEZONE,
  now = new Date()
): boolean {
  const cur = getWorkspaceYearMonth(timezone, now);
  return year > cur.year || (year === cur.year && month > cur.month);
}

export function isCurrentYearMonth(
  year: number,
  month: number,
  timezone = DEFAULT_WORKSPACE_TIMEZONE,
  now = new Date()
): boolean {
  const cur = getWorkspaceYearMonth(timezone, now);
  return year === cur.year && month === cur.month;
}

export function getTimezoneOffsetMs(timezone: string, date: Date): number {
  try {
    const utcStr = date.toLocaleString("en-US", { timeZone: "UTC" });
    const tzStr = date.toLocaleString("en-US", { timeZone: timezone });
    return new Date(tzStr).getTime() - new Date(utcStr).getTime();
  } catch {
    return 0;
  }
}

export function zonedDateTimeToUtc(
  year: number,
  month0: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timezone = DEFAULT_WORKSPACE_TIMEZONE
): Date {
  const approxUtc = new Date(Date.UTC(year, month0, day, hour, minute, second, ms));
  const offset = getTimezoneOffsetMs(timezone, approxUtc);
  return new Date(approxUtc.getTime() - offset);
}

export function validateReportPeriodInput(params: {
  mode: ReportPeriodMode;
  year: number;
  month: number;
  timezone?: string;
  now?: Date;
}): { ok: true } | { ok: false; status: 400; error: string } {
  if (params.mode === "last30") return { ok: true };

  if (
    !Number.isInteger(params.year) ||
    !Number.isInteger(params.month) ||
    params.month < 0 ||
    params.month > 11
  ) {
    return {
      ok: false,
      status: 400,
      error: "Período inválido. Informe ano e mês válidos.",
    };
  }

  if (
    isFutureYearMonth(
      params.year,
      params.month,
      params.timezone || DEFAULT_WORKSPACE_TIMEZONE,
      params.now || new Date()
    )
  ) {
    return {
      ok: false,
      status: 400,
      error: "Relatórios de meses futuros não são permitidos.",
    };
  }

  return { ok: true };
}

export function getStrictPeriodBounds(params: {
  mode: ReportPeriodMode;
  year: number;
  month: number;
  timezone?: string;
  now?: Date;
}): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  label: string;
  prevLabel: string;
  yearMonth: string;
  consolidationStatus: ReportConsolidationStatus;
} {
  const timezone = params.timezone || DEFAULT_WORKSPACE_TIMEZONE;
  const now = params.now || new Date();

  if (params.mode === "last30") {
    const end = new Date(now);
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - 30 * 24 * 60 * 60 * 1000);
    const curYm = getWorkspaceYearMonth(timezone, now);
    return {
      start,
      end,
      prevStart,
      prevEnd,
      label: "Últimos 30 dias",
      prevLabel: "30 dias anteriores",
      yearMonth: curYm.yearMonth,
      consolidationStatus: "partial",
    };
  }

  const curYm = getWorkspaceYearMonth(timezone, now);
  const safeFuture = isFutureYearMonth(params.year, params.month, timezone, now);
  const targetYear = safeFuture ? curYm.year : params.year;
  const targetMonth = safeFuture ? curYm.month : params.month;

  const lastDayOfMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const start = zonedDateTimeToUtc(targetYear, targetMonth, 1, 0, 0, 0, 0, timezone);
  const end = zonedDateTimeToUtc(
    targetYear,
    targetMonth,
    lastDayOfMonth,
    23,
    59,
    59,
    999,
    timezone
  );

  const prevRef = new Date(targetYear, targetMonth - 1, 1);
  const prevYear = prevRef.getFullYear();
  const prevMonth = prevRef.getMonth();
  const prevLastDay = new Date(prevYear, prevMonth + 1, 0).getDate();
  const prevStart = zonedDateTimeToUtc(prevYear, prevMonth, 1, 0, 0, 0, 0, timezone);
  const prevEnd = zonedDateTimeToUtc(
    prevYear,
    prevMonth,
    prevLastDay,
    23,
    59,
    59,
    999,
    timezone
  );

  const fmt = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: timezone,
  });
  const isCurrent = isCurrentYearMonth(targetYear, targetMonth, timezone, now);

  return {
    start,
    end,
    prevStart,
    prevEnd,
    label: fmt.format(new Date(Date.UTC(targetYear, targetMonth, 15))),
    prevLabel: fmt.format(new Date(Date.UTC(prevYear, prevMonth, 15))),
    yearMonth: `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}`,
    consolidationStatus: isCurrent ? "partial" : "closed",
  };
}
