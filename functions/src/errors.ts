export type ApiErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INSUFFICIENT_STOCK"
  | "DUPLICATE"
  | "CASH_CLOSED"
  | "CASH_ALREADY_OPEN"
  | "ALREADY_ASSIGNED"
  | "ALREADY_CANCELLED"
  | "DEBT_ALREADY_PAID"
  | "STORAGE_UNAVAILABLE";

// Errors that map to the public envelope { code, message }.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}
