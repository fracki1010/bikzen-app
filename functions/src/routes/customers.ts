import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import {
  assertCustomerValid,
  createCustomer,
  getCustomer,
  searchCustomers,
  updateCustomer,
  type CustomerInput,
  type CustomerPatch,
} from "../repositories/customerRepository.js";
import {
  getCustomerBalance,
  listCustomerBalances,
  listOpenDebts,
  recordCustomerPayments,
  PAYMENT_METHODS,
} from "../repositories/customerAccountRepository.js";
import { resolvePaymentParts, type PaymentPart } from "../repositories/paymentParts.js";
import { actorOf, requireAdmin } from "./guards.js";
import { createBike, listBikesForCustomer } from "../repositories/bikeRepository.js";
import { invalid, parseText } from "./validation.js";

function parseCustomer(body: Record<string, unknown>): CustomerInput {
  const input = {
    name: parseText(body.name, "name", true) as string,
    phone: parseText(body.phone, "phone", true) as string,
  };
  assertCustomerValid(input);
  return input;
}

function parseCustomerPatch(body: Record<string, unknown>): CustomerPatch {
  const patch: CustomerPatch = {};
  if (body.name !== undefined) patch.name = parseText(body.name, "name", true) as string;
  if (body.phone !== undefined) patch.phone = parseText(body.phone, "phone", true) as string;
  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") invalid("active must be a boolean");
    patch.active = body.active;
  }
  assertCustomerValid(patch);
  return patch;
}

export function customerRoutes(db: Firestore): Router {
  const router = Router();

  router.get("/customers", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    res.json(await searchCustomers(db, res.locals.user.tenantId, q));
  });

  router.post("/customers", async (req, res) => {
    const id = await createCustomer(db, res.locals.user.tenantId, parseCustomer(req.body ?? {}));
    res.status(201).json({ id });
  });

  // Registered before /customers/:id so "balances" is not read as an id.
  router.get("/customers/balances", requireAdmin, async (_req, res) => {
    res.json(await listCustomerBalances(db, res.locals.user.tenantId));
  });

  router.get("/customers/:id", async (req, res) => {
    const customer = await getCustomer(db, res.locals.user.tenantId, String(req.params.id));
    if (!customer) throw new ApiError(404, "NOT_FOUND", "Customer not found");
    res.json(customer);
  });

  router.patch("/customers/:id", async (req, res) => {
    const found = await updateCustomer(
      db,
      res.locals.user.tenantId,
      String(req.params.id),
      parseCustomerPatch(req.body ?? {}),
    );
    if (!found) throw new ApiError(404, "NOT_FOUND", "Customer not found");
    res.json({ id: req.params.id });
  });

  router.get("/customers/:id/bikes", async (req, res) => {
    res.json(await listBikesForCustomer(db, res.locals.user.tenantId, String(req.params.id)));
  });

  // Either one method and amountCents, or payments: [{method, amountCents}] for a payment split in several methods.
  router.post("/customers/:id/payments", requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    const parts: PaymentPart[] = Array.isArray(body.payments)
      ? body.payments
      : [{ method: body.method, amountCents: body.amountCents }];
    if (parts.length === 0) invalid("payments must be a non-empty list");
    for (const part of parts) {
      if (!Number.isSafeInteger(part.amountCents) || part.amountCents <= 0) {
        invalid("amountCents must be a positive whole number of cents");
      }
    }
    const total = parts.reduce((sum, part) => sum + part.amountCents, 0);
    const valid = resolvePaymentParts(PAYMENT_METHODS, total, undefined, parts);
    // Optional: a page loaded before this field existed does not send it.
    const { origin } = body;
    if (origin !== undefined && origin !== "counter" && origin !== "debts") invalid("origin must be counter or debts");
    const ids = await recordCustomerPayments(db, res.locals.user.tenantId, String(req.params.id), valid, actorOf(res), origin);
    res.status(201).json({ id: ids[0], ids });
  });

  router.get("/customers/:id/balance", requireAdmin, async (req, res) => {
    res.json(await getCustomerBalance(db, res.locals.user.tenantId, String(req.params.id)));
  });

  router.get("/customers/:id/debts", requireAdmin, async (req, res) => {
    res.json(await listOpenDebts(db, res.locals.user.tenantId, String(req.params.id)));
  });

  router.post("/bikes", async (req, res) => {
    const body = req.body ?? {};
    const id = await createBike(db, res.locals.user.tenantId, {
      customerId: parseText(body.customerId, "customerId", true) as string,
      brand: parseText(body.brand, "brand", true) as string,
      model: parseText(body.model, "model", true) as string,
      identifier: parseText(body.identifier, "identifier", false) ?? null,
    });
    res.status(201).json({ id });
  });

  return router;
}
