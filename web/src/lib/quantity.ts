import { isQuantity, roundQuantity } from "@bikzen/shared";

// Accepts "0,05", "0.05", "14" and "-2"; null when the text is not a number with at most three decimals.
export function parseQuantity(text: string): number | null {
  const normalized = text.trim().replace(",", ".");
  if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return isQuantity(value) ? roundQuantity(value) : null;
}

// Shows up to three decimals with the Argentine comma: 14.95 -> "14,95".
export function formatQuantity(value: number): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 }).format(value);
}

// Same as formatQuantity but for text inputs, which should show a comma too.
export const toInputQuantity = (value: number) => String(value).replace(".", ",");
