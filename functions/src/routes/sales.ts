import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { isQuantity, roundQuantity } from "@bikzen/shared";
import {
  chargeJob,
  JOB_CHARGE_METHODS,
  recordSale,
  PAYMENT_METHODS,
  type JobChargeMethod,
  type PaymentMethod,
  type SaleInput,
} from "../repositories/salesRepository.js";
import { invalid, parseText } from "./validation.js";
import { requireAdmin } from "./guards.js";

const MAX_LINES = 50;

function parseSale(body: Record<string, unknown>): SaleInput {
  if (!Array.isArray(body.lines) || body.lines.length === 0) invalid("lines must be a non-empty list");
  if (body.lines.length > MAX_LINES) invalid(`a sale has at most ${MAX_LINES} lines`);

  const lines = body.lines.map((raw, index) => {
    const line = (raw ?? {}) as Record<string, unknown>;
    const supplyId = parseText(line.supplyId, `lines[${index}].supplyId`, true) as string;
    if (!isQuantity(line.quantity) || (line.quantity as number) <= 0) {
      invalid(`lines[${index}].quantity must be a positive number with at most three decimals`);
    }
    return { supplyId, quantity: roundQuantity(line.quantity as number) };
  });

  if (!PAYMENT_METHODS.includes(body.paymentMethod as PaymentMethod)) {
    invalid(`paymentMethod must be one of: ${PAYMENT_METHODS.join(", ")}`);
  }
  const paymentMethod = body.paymentMethod as PaymentMethod;
  if (paymentMethod === "account") {
    return { lines, paymentMethod, customerId: parseText(body.customerId, "customerId", true) as string };
  }
  return { lines, paymentMethod };
}

// Admin only: staff never handles stock or money at the counter.
export function salesRoutes(db: Firestore): Router {
  const router = Router();

  // Charges a registered job at its total. Admin only, like counter sales.
  router.post("/jobs/:id/charge", requireAdmin, async (req, res) => {
    const method = (req.body ?? {}).paymentMethod;
    if (!JOB_CHARGE_METHODS.includes(method as JobChargeMethod)) {
      invalid(`paymentMethod must be one of: ${JOB_CHARGE_METHODS.join(", ")}`);
    }
    res.status(201).json(await chargeJob(db, res.locals.user.tenantId, String(req.params.id), method as JobChargeMethod));
  });

  router.post("/sales", requireAdmin, async (req, res) => {
    const sale = await recordSale(db, res.locals.user.tenantId, parseSale(req.body ?? {}));
    res.status(201).json(sale);
  });

  return router;
}
