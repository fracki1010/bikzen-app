import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import {
  assignPendingExpense,
  closeCashSession,
  currentCashSession,
  getCashSessionDetail,
  listCashSessions,
  listPendingExpenses,
  openCashSession,
  recordCashAdjustment,
  type CashSessionFilter,
} from "../repositories/cashRepository.js";
import { invalid } from "./validation.js";
import { actorOf, requireAdmin } from "./guards.js";

// Largest amount accepted, in cents (10,000 million pesos). Keeps sums well inside safe integers.
const MAX_CENTS = 1_000_000_000_000;

function isCents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_CENTS;
}

function parseCents(value: unknown, field: string): number {
  if (!isCents(value)) invalid(`${field} must be a whole number of cents, from zero to ${MAX_CENTS}`);
  return value;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Rejects impossible calendar dates such as 2026-02-31, which Date would silently roll over.
function isCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}
const ARGENTINA_OFFSET = "-03:00"; // Argentina has no daylight saving time.
const MAX_REASON = 120;

// Calendar dates from the filter, as the UTC instants stored in openedAt.
function dayStart(date: string): string {
  return new Date(`${date}T00:00:00${ARGENTINA_OFFSET}`).toISOString();
}
function dayEnd(date: string): string {
  return new Date(`${date}T23:59:59.999${ARGENTINA_OFFSET}`).toISOString();
}

function parseSessionFilter(query: Record<string, unknown>): CashSessionFilter {
  const filter: CashSessionFilter = { limit: 20 };
  if (query.status !== undefined) {
    if (query.status !== "open" && query.status !== "closed") invalid("status must be open or closed");
    filter.status = query.status;
  }
  for (const key of ["from", "to"] as const) {
    const value = query[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || !isCalendarDate(value)) {
      invalid(`${key} must be a date as YYYY-MM-DD`);
    }
    if (key === "from") filter.fromIso = dayStart(value);
    else filter.toIso = dayEnd(value);
  }
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== "string" || Number.isNaN(Date.parse(query.cursor))) invalid("cursor is not valid");
    filter.cursor = query.cursor;
  }
  if (query.limit !== undefined) {
    const limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) invalid("limit must be a whole number from 1 to 50");
    filter.limit = limit;
  }
  return filter;
}

// Admin only: the drawer is opened, counted and closed by the admin.
export function cashRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/cash/current", requireAdmin, async (_req, res) => {
    const current = await currentCashSession(db, res.locals.user.tenantId);
    res.json(current);
  });

  // Filters: status, from and to (calendar dates), cursor (nextCursor of the previous page), limit.
  router.get("/cash/sessions", requireAdmin, async (req, res) => {
    const filter = parseSessionFilter(req.query as Record<string, unknown>);
    res.json(await listCashSessions(db, res.locals.user.tenantId, filter));
  });

  router.get("/cash/sessions/:id", requireAdmin, async (req, res) => {
    res.json(await getCashSessionDetail(db, res.locals.user.tenantId, String(req.params.id)));
  });

  router.post("/cash/sessions", requireAdmin, async (req, res) => {
    const openingCents = parseCents((req.body ?? {}).openingCents, "openingCents");
    const session = await openCashSession(db, res.locals.user.tenantId, openingCents);
    res.status(201).json(session);
  });

  router.post("/cash/close", requireAdmin, async (req, res) => {
    const countedCents = parseCents((req.body ?? {}).countedCents, "countedCents");
    const session = await closeCashSession(db, res.locals.user.tenantId, countedCents);
    res.json(session);
  });

  router.post("/cash/adjustments", requireAdmin, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.direction !== "in" && body.direction !== "out") invalid("direction must be in or out");
    if (!isCents(body.amountCents) || body.amountCents <= 0) {
      invalid("amountCents must be a whole number of cents, greater than zero");
    }
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (reason === "" || reason.length > MAX_REASON) invalid(`reason is required, up to ${MAX_REASON} characters`);
    const id = await recordCashAdjustment(db, res.locals.user.tenantId, {
      direction: body.direction,
      amountCents: body.amountCents,
      reason,
    }, actorOf(res));
    res.status(201).json({ id });
  });

  router.get("/cash/expenses/pending", requireAdmin, async (_req, res) => {
    res.json(await listPendingExpenses(db, res.locals.user.tenantId));
  });

  router.post("/cash/expenses/:id/assign", requireAdmin, async (req, res) => {
    await assignPendingExpense(db, res.locals.user.tenantId, String(req.params.id));
    res.status(204).end();
  });

  return router;
}
