// Stock and recipe quantities are decimals in the supply's unit, with at most three places (0,001).
const STEP = 1000;

export function isQuantity(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  const scaled = value * STEP;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

// Removes binary floating-point noise (14.95 + 0.05 must stay exactly 15, not 15.000000000000002).
export function roundQuantity(value: number): number {
  return Math.round(value * STEP) / STEP;
}
