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
