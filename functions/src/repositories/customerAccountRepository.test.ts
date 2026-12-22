import { describe, expect, it } from "vitest";
import { allocateDebts } from "./customerAccountRepository.js";

const sales = [
  { id: "newer", createdAt: "2026-12-20T10:00:00.000Z", amountCents: 5000 },
  { id: "older", createdAt: "2026-12-10T10:00:00.000Z", amountCents: 3000 },
];

describe("allocateDebts", () => {
  it("lists every debt in full when nothing was paid", () => {
    expect(allocateDebts(sales, 0).map((d) => [d.saleId, d.pendingCents])).toEqual([
      ["older", 3000],
      ["newer", 5000],
    ]);
  });

  it("settles the oldest debt first and leaves a partial balance on the next", () => {
    expect(allocateDebts(sales, 4000).map((d) => [d.saleId, d.pendingCents])).toEqual([["newer", 4000]]);
  });

  it("drops a debt that is fully paid", () => {
    expect(allocateDebts(sales, 3000)).toEqual([
      { saleId: "newer", createdAt: "2026-12-20T10:00:00.000Z", amountCents: 5000, pendingCents: 5000 },
    ]);
  });

  it("returns nothing when payments cover every debt", () => {
    expect(allocateDebts(sales, 8000)).toEqual([]);
  });
});
