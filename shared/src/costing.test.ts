import { describe, expect, it } from "vitest";
import { costCents, profitCents, salePriceCents } from "./costing";

describe("costing", () => {
  it("computes cost from labor plus supply lines in integer cents (AC1)", () => {
    // labor 25.00 + 1 supply line of 15.00 x 1 = 40.00
    expect(costCents(2500, [{ unitCostCents: 1500, quantity: 1 }])).toBe(4000);
  });

  it("computes sale price and profit at a 40% margin (AC2)", () => {
    expect(salePriceCents(4000, 40, null)).toBe(5600);
    expect(profitCents(5600, 4000)).toBe(1600);
  });

  it("uses the price override when present", () => {
    expect(salePriceCents(4000, 40, 5000)).toBe(5000);
  });

  it("rounds the sale price to the nearest cent", () => {
    // 1001 + 1001 * 10 / 100 = 1101.1 -> 1101
    expect(salePriceCents(1001, 10, null)).toBe(1101);
  });
});
