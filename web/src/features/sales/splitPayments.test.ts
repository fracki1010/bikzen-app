import { describe, expect, it } from "vitest";
import { splitState } from "./splitPayments";

describe("splitState", () => {
  it("is complete when the parts add up to the total", () => {
    const state = splitState(
      [
        { method: "cash", amount: "30" },
        { method: "account", amount: "50,00" },
      ],
      8000,
    );
    expect(state.problem).toBeNull();
    expect(state.remainingCents).toBe(0);
    expect(state.parts).toEqual([
      { method: "cash", amountCents: 3000 },
      { method: "account", amountCents: 5000 },
    ]);
  });

  it("reports what is still missing and gives no parts while incomplete", () => {
    const state = splitState([{ method: "cash", amount: "30" }], 8000);
    expect(state.remainingCents).toBe(5000);
    expect(state.parts).toBeNull();
  });

  it("refuses parts that exceed the total", () => {
    const state = splitState(
      [
        { method: "cash", amount: "60" },
        { method: "transfer", amount: "50" },
      ],
      8000,
    );
    expect(state.problem).toBe("Las partes superan el total.");
    expect(state.parts).toBeNull();
  });

  it("refuses an empty, zero or unreadable amount", () => {
    expect(splitState([{ method: "cash", amount: "" }, { method: "transfer", amount: "80" }], 8000).problem).toMatch(/monto/);
    expect(splitState([{ method: "cash", amount: "0" }, { method: "transfer", amount: "80" }], 8000).problem).toMatch(/monto/);
    expect(splitState([{ method: "cash", amount: "abc" }, { method: "transfer", amount: "80" }], 8000).problem).toMatch(/monto/);
  });

  it("refuses the same method twice", () => {
    const state = splitState(
      [
        { method: "cash", amount: "40" },
        { method: "cash", amount: "40" },
      ],
      8000,
    );
    expect(state.problem).toBe("Cada forma de pago puede usarse una sola vez.");
  });
});
