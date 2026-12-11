import { describe, expect, it } from "vitest";
import { isQuantity, roundQuantity } from "./quantity";

describe("quantity", () => {
  it("accepts whole numbers and up to three decimals", () => {
    expect(isQuantity(2)).toBe(true);
    expect(isQuantity(0.05)).toBe(true);
    expect(isQuantity(14.95)).toBe(true);
  });

  it("rejects values with more than three decimals, NaN and non-numbers", () => {
    expect(isQuantity(0.0001)).toBe(false);
    expect(isQuantity(Number.NaN)).toBe(false);
    expect(isQuantity("2")).toBe(false);
  });

  it("removes floating-point noise when adding fractions", () => {
    expect(roundQuantity(14.95 + 0.05)).toBe(15);
    expect(roundQuantity(0.1 + 0.2)).toBe(0.3);
  });
});
