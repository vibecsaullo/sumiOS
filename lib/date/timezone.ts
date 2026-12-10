export const APP_TIMEZONE = "America/Sao_Paulo";

/**
 * Formata uma data (Date, ISO string ou timestamp) para YYYY-MM-DD no fuso America/Sao_Paulo.
 */
export function formatYmdInTz(
  input: Date | string | number = new Date(),
  timeZone = APP_TIMEZONE
): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Formata uma data para YYYY-MM no fuso America/Sao_Paulo.
 */
export function formatYmInTz(
  input: Date | string | number = new Date(),
  timeZone = APP_TIMEZONE
): string {
  const ymd = formatYmdInTz(input, timeZone);
  return ymd ? ymd.slice(0, 7) : "";
}

export function getTodayYmdInTz(timeZone = APP_TIMEZONE): string {
  return formatYmdInTz(new Date(), timeZone);
}

export function getCurrentYmInTz(timeZone = APP_TIMEZONE): string {
  return formatYmInTz(new Date(), timeZone);
}

/**
 * Retorna os limites UTC (startIso, endIso, startMs, endMs) de um dia YYYY-MM-DD em America/Sao_Paulo (-03:00).
 */
export function getDayBoundsInTz(ymd: string): {
  startIso: string;
  endIso: string;
  startMs: number;
  endMs: number;
} {
  const start = new Date(`${ymd}T00:00:00-03:00`);
  const end = new Date(`${ymd}T23:59:59.999-03:00`);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startMs: start.getTime(),
    endMs: end.getTime(),
  };
}

/**
 * Retorna os limites UTC de um mês (year, monthIndex 0..11) em America/Sao_Paulo (-03:00).
 */
export function getMonthBoundsInTz(year: number, monthIndex: number): {
  ym: string;
  startYmd: string;
  endYmd: string;
  startIso: string;
  endIso: string;
  startMs: number;
  endMs: number;
} {
  const m = String(monthIndex + 1).padStart(2, "0");
  const ym = `${year}-${m}`;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const startYmd = `${ym}-01`;
  const endYmd = `${ym}-${String(lastDay).padStart(2, "0")}`;
  const start = new Date(`${startYmd}T00:00:00-03:00`);
  const end = new Date(`${endYmd}T23:59:59.999-03:00`);
  return {
    ym,
    startYmd,
    endYmd,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startMs: start.getTime(),
    endMs: end.getTime(),
  };
}

/**
 * Desloca N dias a partir de uma data YYYY-MM-DD retornando YYYY-MM-DD.
 */
export function shiftYmdDays(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}
