import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiJson } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";

// One open debt of the customer. pendingCents is what is still owed after the payments, oldest debts first.
export interface OpenDebt {
  saleId: string;
  createdAt: string;
  amountCents: number;
  pendingCents: number;
  description: string;
  bike: string | null;
}

// Lists the customer's open debts (sales on account not yet paid). Read only: charging them is a separate step.
// onAddToCart receives the amount to charge now, in cents. Empty input means the whole pending amount.
export function CustomerDebts({
  customerId,
  onAddToCart,
}: {
  customerId: string;
  onAddToCart?: (amountCents: number) => void;
}) {
  const debts = useQuery({
    queryKey: ["customerDebts", customerId],
    queryFn: () => apiJson<OpenDebt[]>(`/api/customers/${customerId}/debts`),
  });
  const [amountText, setAmountText] = useState("");

  if (debts.isPending) return <p className="text-body-md text-on-surface-variant">Cargando deudas...</p>;
  if (debts.isError) return <p className="text-body-md text-error">No se pudieron cargar las deudas.</p>;
  if (debts.data.length === 0) {
    return <p className="text-body-md text-on-surface-variant">Este cliente no tiene deudas pendientes.</p>;
  }

  const totalPendingCents = debts.data.reduce((sum, debt) => sum + debt.pendingCents, 0);
  const typedCents = amountText.trim() === "" ? totalPendingCents : parseMoneyToCents(amountText);
  const amountCents = typedCents !== null && typedCents > 0 && typedCents <= totalPendingCents ? typedCents : null;

  return (
    <div className="flex flex-col gap-4">
      {onAddToCart && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg text-on-surface">Monto a cobrar (vacío = todo)</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Monto a cobrar"
              aria-invalid={amountCents === null}
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
              className="h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </label>
          {amountCents === null && (
            <p className="text-body-sm text-error">Ingresá un monto mayor a cero y no mayor a lo que debe.</p>
          )}
          <button
            type="button"
            disabled={amountCents === null}
            onClick={() => amountCents !== null && onAddToCart?.(amountCents)}
            className="min-h-11 rounded-xl bg-primary px-4 text-label-lg font-semibold text-on-primary disabled:opacity-50"
          >
            Agregar al carrito
          </button>
        </div>
      )}
      <ul aria-label="Deudas del cliente" className="divide-y divide-surface-container rounded-xl bg-surface-container-lowest ring-1 ring-outline-variant/40">
      {debts.data.map((debt) => (
        <li key={debt.saleId} className="flex min-h-11 items-center justify-between gap-3 p-4">
          <div className="min-w-0 pr-2">
            <span className="block text-label-md text-on-surface-variant">
              {new Date(debt.createdAt).toLocaleDateString("es-AR")}
              {debt.bike ? ` · ${debt.bike}` : ""}
            </span>
            <span className="mt-0.5 block truncate text-body-lg font-medium text-on-surface">{debt.description}</span>
            {debt.pendingCents < debt.amountCents && (
              <span className="block text-body-sm text-on-surface-variant">
                Total {formatMoney(debt.amountCents)}, ya pagado {formatMoney(debt.amountCents - debt.pendingCents)}
              </span>
            )}
          </div>
          <span className="shrink-0 text-headline-sm tabular-nums text-on-surface">{formatMoney(debt.pendingCents)}</span>
        </li>
      ))}
      </ul>
    </div>
  );
}
