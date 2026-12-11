import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { ApiError } from "../errors.js";
import {
  assertCustomerValid,
  createCustomer,
  searchCustomers,
  updateCustomer,
  type CustomerInput,
} from "../repositories/customerRepository.js";
import { createBike, listBikesForCustomer } from "../repositories/bikeRepository.js";
import { invalid } from "./validation.js";

function parseText(value: unknown, field: string, required: boolean): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") invalid(`${field} must be a string`);
  const trimmed = (value as string).trim();
  if (required && trimmed === "") invalid(`${field} is required`);
  return trimmed;
}

function parseCustomer(body: Record<string, unknown>): CustomerInput {
  const input = {
    name: parseText(body.name, "name", true) as string,
    phone: parseText(body.phone, "phone", true) as string,
  };
  assertCustomerValid(input);
  return input;
}

function parseCustomerPatch(body: Record<string, unknown>): Partial<CustomerInput> {
  const patch: Partial<CustomerInput> = {};
  if (body.name !== undefined) patch.name = parseText(body.name, "name", true) as string;
  if (body.phone !== undefined) patch.phone = parseText(body.phone, "phone", true) as string;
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
