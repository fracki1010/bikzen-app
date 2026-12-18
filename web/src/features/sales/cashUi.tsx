import { formatMoney } from "../catalog/money";

// Open/closed state as a pill, shared by the panel, the list and the detail.
export function CashStatusPill({ open }: { open: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label-md font-semibold ${
        open ? "bg-primary-container text-on-primary-container" : "bg-surface-container-high text-on-surface-variant"
      }`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${open ? "bg-primary" : "bg-outline"}`} />
      {open ? "Abierta" : "Cerrada"}
    </span>
  );
}

// Difference between counted and expected cash. Zero is quiet; any gap is named and colored.
export function DifferenceChip({ cents }: { cents: number }) {
  const tone = cents === 0 ? "bg-surface-container-high text-on-surface-variant" : "bg-error-container text-on-error-container";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-label-md font-semibold tabular-nums ${tone}`}>
      Diferencia {formatMoney(cents)}
    </span>
  );
}
