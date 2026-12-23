import { describe, expect, it } from "vitest";
import { parseSmallQuantity, quantityLabel, smallQuantityLabel } from "./units";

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

  it("shows both units", () => {
    expect(quantityLabel(0.015, "l")).toBe("0,015 l");
    expect(smallQuantityLabel(0.007, "l")).toBe("7 ml");
    expect(smallQuantityLabel(0.5, "unit")).toBe("0,5 u.");
  });
});
