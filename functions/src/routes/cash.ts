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
} from "../repositories/cashRepository.js";
import { invalid } from "./validation.js";
import { requireAdmin } from "./guards.js";

function parseCents(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    invalid(`${field} must be a whole number of cents, zero or more`);
  }
  return value as number;
}

// Admin only: the drawer is opened, counted and closed by the admin.
export function cashRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/cash/current", requireAdmin, async (_req, res) => {
    const current = await currentCashSession(db, res.locals.user.tenantId);
    res.json(current);
  });

  router.get("/cash/sessions", requireAdmin, async (_req, res) => {
    res.json(await listCashSessions(db, res.locals.user.tenantId));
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

  router.get("/cash/expenses/pending", requireAdmin, async (_req, res) => {
    res.json(await listPendingExpenses(db, res.locals.user.tenantId));
  });

  router.post("/cash/expenses/:id/assign", requireAdmin, async (req, res) => {
    await assignPendingExpense(db, res.locals.user.tenantId, String(req.params.id));
    res.status(204).end();
  });

  return router;
}
