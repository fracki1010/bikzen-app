export interface SupplyLine {
  unitCostCents: number;
  quantity: number;
}

// All money is integer cents; quantities are integers in the supply's unit.
export function costCents(laborCents: number, lines: SupplyLine[]): number {
  return lines.reduce((total, line) => total + line.unitCostCents * line.quantity, laborCents);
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
