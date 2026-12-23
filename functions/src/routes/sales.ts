import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { isQuantity, roundQuantity } from "@bikzen/shared";
import {
  cancelSale,
  chargeJob,
  listSales,
  JOB_CHARGE_METHODS,
  recordSale,
  PAYMENT_METHODS,
  type JobChargeMethod,
  type PaymentMethod,
  type SaleInput,
  type SupplyLineInput,
} from "../repositories/salesRepository.js";
import type { PaymentPart } from "../repositories/paymentParts.js";
import { dayEnd, dayStart, invalid, isCalendarDate, isInt, parseText } from "./validation.js";
import { actorOf, requireAdmin } from "./guards.js";

const MAX_LINES = 50;
const MAX_DESCRIPTION_LENGTH = 200;
const MAX_REASON = 120;
// Every sale of the period is read to add it up, so the period has a limit.
const MAX_PERIOD_DAYS = 366;
const DAY_MS = 86_400_000;

function parsePeriod(query: Record<string, unknown>): { fromIso: string; toIso: string } {
  const { from, to } = query;
  if (typeof from !== "string" || !isCalendarDate(from)) invalid("from must be a date as YYYY-MM-DD");
  if (typeof to !== "string" || !isCalendarDate(to)) invalid("to must be a date as YYYY-MM-DD");
  if (from > to) invalid("from cannot be after to");
  if ((Date.parse(to) - Date.parse(from)) / DAY_MS >= MAX_PERIOD_DAYS) invalid(`the period has at most ${MAX_PERIOD_DAYS} days`);
  return { fromIso: dayStart(from), toIso: dayEnd(to) };
}

function parseSale(body: Record<string, unknown>): SaleInput {
  const sale = parseSaleBase(body);
  if (body.debtPaymentCents === undefined) return sale;
  if (!isInt(body.debtPaymentCents) || (body.debtPaymentCents as number) <= 0) {
    invalid("debtPaymentCents must be a positive integer");
  }
  return { ...sale, debtPaymentCents: body.debtPaymentCents as number };
}

function parseSaleBase(body: Record<string, unknown>): SaleInput {
  if (!Array.isArray(body.lines) || body.lines.length === 0) invalid("lines must be a non-empty list");
  if (body.lines.length > MAX_LINES) invalid(`a sale has at most ${MAX_LINES} lines`);

  const lines = body.lines.map((raw, index) => {
    const line = (raw ?? {}) as Record<string, unknown>;
    if (line.kind !== undefined && line.kind !== "service") invalid(`lines[${index}].kind must be "service" when sent`);
    if (line.kind === "service") {
      const description = parseText(line.description, `lines[${index}].description`, true) as string;
      if (description.length > MAX_DESCRIPTION_LENGTH) invalid(`lines[${index}].description is too long`);
      if (!isInt(line.unitPriceCents) || (line.unitPriceCents as number) <= 0) {
        invalid(`lines[${index}].unitPriceCents must be a positive integer`);
      }
      const bikeId = parseText(line.bikeId, `lines[${index}].bikeId`, false);
      return {
        kind: "service" as const,
        description,
        unitPriceCents: line.unitPriceCents as number,
        bikeId: bikeId || undefined,
        supplies: parseUsedSupplies(line.supplies, `lines[${index}].supplies`),
      };
    }
    const supplyId = parseText(line.supplyId, `lines[${index}].supplyId`, true) as string;
    if (!isQuantity(line.quantity) || (line.quantity as number) <= 0) {
      invalid(`lines[${index}].quantity must be a positive number with at most three decimals`);
    }
    return { supplyId, quantity: roundQuantity(line.quantity as number) };
  });

  // Split payment: the parts are checked by the repository, inside the sale transaction, against the real total.
  if (body.payments !== undefined) {
    const customerId = parseText(body.customerId, "customerId", false);
    return { lines, payments: parseParts(body.payments), customerId };
  }

  if (!PAYMENT_METHODS.includes(body.paymentMethod as PaymentMethod)) {
    invalid(`paymentMethod must be one of: ${PAYMENT_METHODS.join(", ")}`);
  }
  const paymentMethod = body.paymentMethod as PaymentMethod;
  if (paymentMethod === "account") {
    return { lines, paymentMethod, customerId: parseText(body.customerId, "customerId", true) as string };
  }
  // Optional for other methods: the customer is still needed to check that a service bike is theirs.
  const customerId = parseText(body.customerId, "customerId", false);
  return { lines, paymentMethod, ...(customerId ? { customerId } : {}) };
}

// Supplies spent in a quick service, in the unit of each supply. Optional: absent means none.
function parseUsedSupplies(raw: unknown, field: string): SupplyLineInput[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) invalid(`${field} must be a list`);
  if (raw.length > MAX_LINES) invalid(`${field} has at most ${MAX_LINES} supplies`);
  const supplies = raw.map((item, index) => {
    const used = (item ?? {}) as Record<string, unknown>;
    const supplyId = parseText(used.supplyId, `${field}[${index}].supplyId`, true) as string;
    if (!isQuantity(used.quantity) || used.quantity <= 0) {
      invalid(`${field}[${index}].quantity must be a positive number with at most three decimals`);
    }
    return { supplyId, quantity: roundQuantity(used.quantity) };
  });
  if (new Set(supplies.map((used) => used.supplyId)).size !== supplies.length) invalid(`${field} cannot repeat a supply`);
  return supplies;
}

function parseParts(raw: unknown): PaymentPart[] {
  if (!Array.isArray(raw) || raw.length === 0) invalid("payments must be a non-empty list");
  return raw.map((part) => {
    const row = (part ?? {}) as Record<string, unknown>;
    return { method: String(row.method ?? ""), amountCents: row.amountCents as number };
  });
}

// Admin only: staff never handles stock or money at the counter.
export function salesRoutes(db: Firestore): Router {
  const router = Router();

  // Charges a registered job at its total, in one method or split in parts. Admin only, like counter sales.
  router.post("/jobs/:id/charge", requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    if (body.payments !== undefined) {
      const input = { payments: parseParts(body.payments) };
      res.status(201).json(await chargeJob(db, res.locals.user.tenantId, String(req.params.id), input, actorOf(res)));
      return;
    }
    const method = body.paymentMethod;
    if (!JOB_CHARGE_METHODS.includes(method as JobChargeMethod)) {
      invalid(`paymentMethod must be one of: ${JOB_CHARGE_METHODS.join(", ")}`);
    }
    const input = { paymentMethod: method as JobChargeMethod };
    res.status(201).json(await chargeJob(db, res.locals.user.tenantId, String(req.params.id), input, actorOf(res)));
  });

  router.post("/sales/:id/cancel", requireAdmin, async (req, res) => {
    const reason = parseText((req.body ?? {}).reason, "reason", true) as string;
    if (reason.length > MAX_REASON) invalid(`reason must be at most ${MAX_REASON} characters`);
    await cancelSale(db, res.locals.user.tenantId, String(req.params.id), reason, actorOf(res));
    res.json({ id: String(req.params.id), status: "cancelled" });
  });

  // Sales of a period (from and to, calendar dates, both included), newest first, each with its lines.
  router.get("/sales", requireAdmin, async (req, res) => {
    const { fromIso, toIso } = parsePeriod(req.query as Record<string, unknown>);
    res.json({ sales: await listSales(db, res.locals.user.tenantId, fromIso, toIso) });
  });

  router.post("/sales", requireAdmin, async (req, res) => {
    const sale = await recordSale(db, res.locals.user.tenantId, parseSale(req.body ?? {}), actorOf(res));
    res.status(201).json(sale);
  });

  return router;
}
