import { isQuantity, roundQuantity } from "@bikzen/shared";
import { formatQuantity, parseQuantity } from "./quantity";

export type SupplyUnit = "unit" | "cm" | "l" | "kg";

// Stock, purchases and prices use the supply's own unit. What a service spends is typed in the small one:
// `small` of them make `perUnit` (1000 ml = 1 l).
export const UNITS: Record<
  SupplyUnit,
  { option: string; one: string; many: string; short: string; small: string; perUnit: number; quick: { label: string; text: string }[] }
> = {
  unit: {
    option: "Unidad",
    one: "unidad",
    many: "unidades",
    short: "u.",
    small: "u.",
    perUnit: 1,
    quick: [
      { label: "¼", text: "0,25" },
      { label: "½", text: "0,5" },
      { label: "1", text: "1" },
    ],
  },
  cm: { option: "Centímetro", one: "cm", many: "cm", short: "cm", small: "cm", perUnit: 1, quick: sameText("5", "10", "50") },
  l: { option: "Litro", one: "litro", many: "litros", short: "l", small: "ml", perUnit: 1000, quick: sameText("5", "10", "50") },
  kg: { option: "Kilo", one: "kilo", many: "kilos", short: "kg", small: "g", perUnit: 1000, quick: sameText("5", "10", "50") },
};

function sameText(...values: string[]) {
  return values.map((value) => ({ label: value, text: value }));
}

export const quantityLabel = (quantity: number, unit: SupplyUnit) => `${formatQuantity(quantity)} ${UNITS[unit].short}`;

// What is left, the way it looks on the shelf: whole units, and how far along the open one is.
// `bikesPerUnit` counts the bikes already done with it; it is approximate when services spend different amounts.
export function stockLabel({ stockQuantity, unit, bikesPerUnit }: { stockQuantity: number; unit: SupplyUnit; bikesPerUnit?: number | null }): string {
  if (stockQuantity <= 0) return "Agotado";
  const whole = Math.floor(stockQuantity);
  const open = roundQuantity(stockQuantity - whole);
  if (unit !== "unit" || open === 0) return quantityLabel(stockQuantity, unit);
  if (!bikesPerUnit) return whole === 0 ? "Una abierta" : `${quantityLabel(whole, unit)} + una abierta`;
  const done = Math.max(1, Math.round((1 - open) * bikesPerUnit));
  const used = `usada en ${done} de ${bikesPerUnit} ${bikesPerUnit === 1 ? "bici" : "bicis"}`;
  return whole === 0 ? `Una abierta: ${used}` : `${quantityLabel(whole, unit)} · abierta: ${used}`;
}

export const smallQuantityLabel = (quantity: number, unit: SupplyUnit) =>
  `${formatQuantity(quantity * UNITS[unit].perUnit)} ${UNITS[unit].small}`;

// "5" of a supply kept in liters is 0.005. Null when it is not positive or finer than the stock can hold (1 ml, 1 g).
export function parseSmallQuantity(text: string, unit: SupplyUnit): number | null {
  const typed = parseQuantity(text);
  if (typed === null || typed <= 0) return null;
  const quantity = typed / UNITS[unit].perUnit;
  return isQuantity(quantity) ? roundQuantity(quantity) : null;
}
