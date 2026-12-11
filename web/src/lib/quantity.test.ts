import { describe, expect, it } from "vitest";
import { formatQuantity, parseQuantity } from "./quantity";

describe("quantity", () => {
  it("parses comma or dot decimals with up to three places", () => {
    expect(parseQuantity("0,05")).toBe(0.05);
    expect(parseQuantity("0.05")).toBe(0.05);
    expect(parseQuantity("14,95")).toBe(14.95);
    expect(parseQuantity("-2")).toBe(-2);
  });

  it("rejects text, empty values and more than three decimals", () => {
    expect(parseQuantity("")).toBeNull();
    expect(parseQuantity("abc")).toBeNull();
    expect(parseQuantity("0,0001")).toBeNull();
  });

  it("shows fractions with a comma", () => {
    expect(formatQuantity(14.95)).toBe("14,95");
    expect(formatQuantity(9)).toBe("9");
  });
});
