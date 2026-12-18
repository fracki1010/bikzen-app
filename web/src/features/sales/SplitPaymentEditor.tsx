import { formatMoney } from "../catalog/money";
import { splitState, type PaymentRow } from "./splitPayments";

const FIELD =
  "min-h-11 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

export interface PaymentOption {
  value: string;
  label: string;
}

// Rows of one payment split in several methods. The parent owns the rows and decides what "Cobrar" sends.
export function SplitPaymentEditor({
  totalCents,
  options,
  rows,
  onChange,
}: {
  totalCents: number;
  options: PaymentOption[];
  rows: PaymentRow[];
  onChange: (rows: PaymentRow[]) => void;
}) {
  const state = splitState(rows, totalCents);
  const labelOf = (value: string) => options.find((option) => option.value === value)?.label ?? value;

  function update(index: number, patch: Partial<PaymentRow>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    const unused = options.find((option) => !rows.some((row) => row.method === option.value));
    if (unused) onChange([...rows, { method: unused.value, amount: "" }]);
  }

  return (
    <div aria-label="Partes del pago" className="flex flex-col gap-2 rounded-xl bg-surface-container p-3">
      {rows.map((row, index) => (
        <div key={index} className="flex items-center gap-2">
          <select
            aria-label={`Forma de pago de la parte ${index + 1}`}
            value={row.method}
            onChange={(e) => update(index, { method: e.target.value })}
            className={`${FIELD} flex-1`}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            aria-label={`Monto de la parte ${index + 1}`}
            inputMode="decimal"
            placeholder="0,00"
            value={row.amount}
            onChange={(e) => update(index, { amount: e.target.value })}
            className={`${FIELD} w-32 tabular-nums`}
          />
          {rows.length > 1 && (
            <button
              type="button"
              aria-label={`Quitar la parte ${index + 1}`}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
              className="min-h-11 min-w-11 rounded-full text-on-surface-variant hover:bg-surface-container-high"
            >
              ×
            </button>
          )}
        </div>
      ))}

      {rows.length < options.length && (
        <button type="button" onClick={addRow} className="min-h-11 self-start rounded-full px-3 text-label-lg font-semibold text-primary">
          Agregar parte
        </button>
      )}

      <p className="text-body-sm text-on-surface-variant" aria-live="polite">
        {state.problem ??
          (state.remainingCents === 0
            ? `Completo: ${rows.map((row) => labelOf(row.method)).join(" + ")}`
            : `Faltan ${formatMoney(state.remainingCents)} de ${formatMoney(totalCents)}`)}
      </p>
    </div>
  );
}
