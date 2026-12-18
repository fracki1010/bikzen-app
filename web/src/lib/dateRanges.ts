// Calendar dates (YYYY-MM-DD) in Argentina time, where the business operates.
const ARG_TIME_ZONE = "America/Argentina/Buenos_Aires";

export function todayArg(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ARG_TIME_ZONE }).format(new Date());
}

export function shiftDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function firstOfMonth(ymd: string): string {
  return `${ymd.slice(0, 7)}-01`;
}

export function lastOfPreviousMonth(ymd: string): string {
  return shiftDays(firstOfMonth(ymd), -1);
}

export function previousMonthStart(ymd: string): string {
  return firstOfMonth(lastOfPreviousMonth(ymd));
}
