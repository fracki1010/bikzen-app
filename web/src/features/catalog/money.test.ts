import { describe, expect, it } from "vitest";
import { parseMoneyToCents } from "./money";

describe("parseMoneyToCents", () => {
  it("accepts a comma as the decimal separator", () => {
    expect(parseMoneyToCents("15,00")).toBe(1500);
    expect(parseMoneyToCents("2,5")).toBe(250);
  });

  it("still accepts a dot as the decimal separator", () => {
    expect(parseMoneyToCents("15.00")).toBe(1500);
  });

  it("rejects thousand separators, letters and more than two decimals", () => {
    expect(parseMoneyToCents("1.500,00")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
    expect(parseMoneyToCents("1,234")).toBeNull();
  });
});
