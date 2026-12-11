import { ApiError } from "../errors.js";

export function invalid(message: string): never {
  throw new ApiError(400, "VALIDATION", message);
}

export function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}
