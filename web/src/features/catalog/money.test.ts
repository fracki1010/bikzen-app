import { describe, expect, it } from "vitest";
import { formatCents, formatMoney, parseMoneyToCents } from "./money";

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

describe("formatCents", () => {
  it("formats with a comma decimal and a dot thousands separator", () => {
    expect(formatCents(150000)).toBe("1.500,00");
    expect(formatCents(5600)).toBe("56,00");
    expect(formatCents(5)).toBe("0,05");
    expect(formatCents(0)).toBe("0,00");
  });

  it("keeps the sign for negative amounts", () => {
    expect(formatCents(-150)).toBe("-1,50");
  });
});

describe("formatMoney", () => {
  it("prefixes the amount with the currency sign", () => {
    expect(formatMoney(150000)).toBe("$ 1.500,00");
  });
});
