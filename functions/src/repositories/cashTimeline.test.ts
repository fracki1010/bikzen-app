import { describe, expect, it } from "vitest";
import { cashTimeline, totalsByMethod } from "./cashTimeline.js";

const by = { createdBy: { uid: "u1", name: "Franco" } };
const at = (hour: number) => ({ createdAt: `2026-12-22T${hour}:00:00.000Z` });

const rows = cashTimeline({
  sales: [
    { id: "split", data: { ...at(12), ...by, paymentMethod: "mixed", totalCents: 5000, lines: [{ name: "Cámara" }, { description: "Ajuste" }], payments: [{ method: "cash", amountCents: 2000 }, { method: "account", amountCents: 3000 }] } },
    { id: "charge", data: { ...at(10), ...by, paymentMethod: "transfer", totalCents: 700, lines: [], jobId: "j1" } },
  ],
  customerPayments: [{ id: "p1", data: { ...at(13), ...by, customerId: "c1", method: "cash", amountCents: 400 } }],
  cashMovements: [
    { id: "e1", data: { ...at(11), type: "expense", amountCents: 300 } },
    { id: "in", data: { ...at(14), ...by, type: "adjustment", direction: "in", amountCents: 50, reason: "Cambio" } },
    { id: "out", data: { ...at(15), ...by, type: "adjustment", direction: "out", amountCents: 1000, reason: "Retiro" } },
  ],
});

describe("cashTimeline", () => {
  it("merges every movement in time order, one row per payment part", () => {
    expect(rows.map((r) => [r.id, r.kind, r.method, r.amountCents])).toEqual([
      ["charge", "job", "transfer", 700],
      ["e1", "expense", "cash", -300],
      ["split", "sale", "cash", 2000],
      ["split", "sale", "account", 3000],
      ["p1", "debt_payment", "cash", 400],
      ["in", "adjustment", "cash", 50],
      ["out", "adjustment", "cash", -1000],
    ].map(([id, kind, method, cents]) => [kind === "sale" || kind === "job" ? `${id}:${method}` : id, kind, method, cents]));
  });

  it("links each row to its source and keeps the description and the user", () => {
    expect(rows[0]).toMatchObject({ source: { type: "job", id: "j1" }, user: "Franco" });
    expect(rows[2]).toMatchObject({ source: { type: "sale", id: "split" }, description: "Cámara, Ajuste" });
    expect(rows[4]).toMatchObject({ source: { type: "customer", id: "c1" } });
    expect(rows[6]).toMatchObject({ description: "Retiro", source: null });
  });

  it("leaves the user empty on movements recorded before users were stored", () => {
    expect(rows[1]?.user).toBeNull();
  });

  it("says where each movement was made", () => {
    expect(rows.map((row) => row.origin)).toEqual(["counter", "stock", "counter", "counter", null, "cash", "cash"]);
    const [payment] = cashTimeline({
      sales: [],
      customerPayments: [{ id: "p2", data: { ...at(11), customerId: "c1", method: "cash", amountCents: 1, origin: "debts" } }],
      cashMovements: [],
    });
    expect(payment?.origin).toBe("debts");
  });

  it("puts a cancellation in Caja, also for the parts not paid in cash", () => {
    const cancelled = cashTimeline({
      sales: [{ id: "s", data: { ...at(11), paymentMethod: "transfer", totalCents: 5, lines: [], status: "cancelled", cancelledAt: at(12).createdAt, cancelReason: "Error" } }],
      customerPayments: [],
      cashMovements: [],
    });
    expect(cancelled.map((row) => [row.kind, row.origin])).toEqual([["sale", "counter"], ["cancellation", "cash"]]);
  });

  it("totals by method match the rows", () => {
    expect(totalsByMethod(rows)).toEqual({ cash: 1150, transfer: 700, account: 3000 });
  });
});
