import { describe, expect, it } from "vitest";
import { parseSmallQuantity, quantityLabel, smallQuantityLabel, stockLabel } from "./units";

describe("units", () => {
  it("turns milliliters and grams into the stock unit", () => {
    expect(parseSmallQuantity("5", "l")).toBe(0.005);
    expect(parseSmallQuantity("1500", "kg")).toBe(1.5);
    expect(parseSmallQuantity("0,25", "unit")).toBe(0.25);
    expect(parseSmallQuantity("50", "cm")).toBe(50);
  });

  it("refuses what the stock cannot hold", () => {
    for (const text of ["", "abc", "0", "-5", "2,5", "0,5"]) expect(parseSmallQuantity(text, "l"), text).toBeNull();
  });

  it("shows whole units and how far along the open one is", () => {
    const label = (stockQuantity: number, bikesPerUnit?: number | null) => stockLabel({ stockQuantity, unit: "unit", bikesPerUnit });
    expect(label(1.968, 40)).toBe("1 u. · abierta: usada en 1 de 40 bicis");
    expect(label(1.025, 40)).toBe("1 u. · abierta: usada en 39 de 40 bicis");
    expect(label(0.5, 40)).toBe("Una abierta: usada en 20 de 40 bicis");
    expect(label(1.999, 40)).toBe("1 u. · abierta: usada en 1 de 40 bicis");
    expect(label(1.968)).toBe("1 u. + una abierta");
    expect(label(0.5, null)).toBe("Una abierta");
    expect(label(2, 40)).toBe("2 u.");
    expect(label(0, 40)).toBe("Agotado");
    expect(stockLabel({ stockQuantity: 0.015, unit: "l" })).toBe("0,015 l");
  });

  it("shows both units", () => {
    expect(quantityLabel(0.015, "l")).toBe("0,015 l");
    expect(smallQuantityLabel(0.007, "l")).toBe("7 ml");
    expect(smallQuantityLabel(0.5, "unit")).toBe("0,5 u.");
  });
});
