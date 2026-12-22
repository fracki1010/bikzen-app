import { describe, expect, it } from "vitest";
import { bikeServiceEntries } from "./bikeRepository.js";

describe("bikeServiceEntries", () => {
  const sale = {
    id: "sale-1",
    createdAt: "2026-12-22T10:00:00.000Z",
    lines: [
      { supplyId: "cable", name: "Cable", quantity: 1, unitPriceCents: 900, lineTotalCents: 900 },
      { kind: "service", description: "Cambio de cubierta", unitPriceCents: 1500, quantity: 1, lineTotalCents: 1500, bikeId: "bici-1" },
      { kind: "service", description: "Revisión", unitPriceCents: 800, quantity: 1, lineTotalCents: 800, bikeId: "bici-2" },
      { kind: "service", description: "Sin bici", unitPriceCents: 300, quantity: 1, lineTotalCents: 300, bikeId: null },
    ],
  };

  it("returns only the service lines done on the requested bike", () => {
    expect(bikeServiceEntries(sale, "bici-1")).toEqual([
      { saleId: "sale-1", createdAt: "2026-12-22T10:00:00.000Z", description: "Cambio de cubierta", priceCents: 1500 },
    ]);
  });

  it("ignores supply lines and services without a bike", () => {
    expect(bikeServiceEntries(sale, "otra-bici")).toEqual([]);
  });

  it("returns nothing for a sale stored without lines", () => {
    expect(bikeServiceEntries({ id: "old", createdAt: "2026-01-01T00:00:00.000Z" }, "bici-1")).toEqual([]);
  });
});
