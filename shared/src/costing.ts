export interface SupplyLine {
  unitCostCents: number;
  quantity: number;
}

// All money is integer cents. Quantities may be fractions, so the total is rounded to the cent once, at the end.
export function costCents(laborCents: number, lines: SupplyLine[]): number {
  const supplies = lines.reduce((total, line) => total + line.unitCostCents * line.quantity, 0);
  return Math.round(laborCents + supplies);
}

export function salePriceCents(
  costCentsValue: number,
  marginPercent: number,
  overrideCents: number | null,
): number {
  if (overrideCents !== null) return overrideCents;
  return costCentsValue + Math.round((costCentsValue * marginPercent) / 100);
}

export function profitCents(salePrice: number, costCentsValue: number): number {
  return salePrice - costCentsValue;
}
