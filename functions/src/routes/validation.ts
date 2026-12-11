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
