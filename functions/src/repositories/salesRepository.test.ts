import { describe, expect, it } from "vitest";
import { isServiceLine, saleStatusOf, splitDebtParts } from "./salesRepository.js";

describe("isServiceLine", () => {
  it("treats a line with kind service as a service", () => {
    expect(isServiceLine({ kind: "service", description: "Cambio de cubierta", unitPriceCents: 5000 })).toBe(true);
  });

  it("treats a line without kind as a supply line, as before", () => {
    expect(isServiceLine({ supplyId: "abc", quantity: 2 })).toBe(false);
  });
});

describe("saleStatusOf", () => {
  it("reads a sale stored before the status field as confirmed", () => {
    expect(saleStatusOf({ totalCents: 1000 })).toBe("confirmed");
  });

  it("keeps a confirmed sale confirmed", () => {
    expect(saleStatusOf({ status: "confirmed" })).toBe("confirmed");
  });

  it("reads a cancelled sale as cancelled", () => {
    expect(saleStatusOf({ status: "cancelled" })).toBe("cancelled");
  });
});

describe("splitDebtParts", () => {
  it("gives the debt the first money and keeps the rest for the sale", () => {
    const parts = [{ method: "cash", amountCents: 1000 }, { method: "transfer", amountCents: 500 }];
    expect(splitDebtParts(parts, 1200)).toEqual({
      debtParts: [{ method: "cash", amountCents: 1000 }, { method: "transfer", amountCents: 200 }],
      saleParts: [{ method: "transfer", amountCents: 300 }],
    });
  });

  it("leaves every part to the sale when there is no debt", () => {
    const parts = [{ method: "cash", amountCents: 700 }];
    expect(splitDebtParts(parts, 0)).toEqual({ debtParts: [], saleParts: parts });
  });

  it("gives the whole payment to the debt when the sale part is zero", () => {
    const parts = [{ method: "mercadopago", amountCents: 800 }];
    expect(splitDebtParts(parts, 800)).toEqual({
      debtParts: [{ method: "mercadopago", amountCents: 800 }],
      saleParts: [],
    });
  });
});
