import { ApiError } from "../errors.js";

export function invalid(message: string): never {
  throw new ApiError(400, "VALIDATION", message);
}

export function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

export function parseText(value: unknown, field: string, required: boolean): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") invalid(`${field} must be a string`);
  const trimmed = (value as string).trim();
  if (required && trimmed === "") invalid(`${field} is required`);
  return trimmed;
}

// Optional free text shown to the owner. Empty means "no text" (null); undefined means "not sent".
export const MAX_DETAIL_LENGTH = 2000;

export function parseDetail(value: unknown, field: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") invalid(`${field} must be a string or null`);
  const trimmed = (value as string).trim();
  if (trimmed.length > MAX_DETAIL_LENGTH) invalid(`${field} must be at most ${MAX_DETAIL_LENGTH} characters`);
  return trimmed === "" ? null : trimmed;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Rejects impossible calendar dates such as 2026-02-31, which Date would silently roll over.
export function isCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

const ARGENTINA_OFFSET = "-03:00"; // Argentina has no daylight saving time.

// Calendar dates from the filter, as the UTC instants the records store.
export function dayStart(date: string): string {
  return new Date(`${date}T00:00:00${ARGENTINA_OFFSET}`).toISOString();
}
export function dayEnd(date: string): string {
  return new Date(`${date}T23:59:59.999${ARGENTINA_OFFSET}`).toISOString();
}
