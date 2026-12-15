import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney } from "../catalog/money";
import { parseQuantity, formatQuantity } from "../../lib/quantity";
import { LoadingState } from "../../components/LoadingState";
import { CustomerPicker, type PickerCustomer } from "./CustomerPicker";
import { DebtPaymentForm } from "./DebtPaymentForm";

interface SupplyForSale {
  id: string;
  name: string;
  unit: "unit" | "cm";
  stockQuantity: number;
  salePriceCents: number | null;
}

type PaymentMethod = "cash" | "transfer" | "mercadopago" | "account";

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
  account: "A cuenta",
};

const FIELD =
  "h-12 min-h-11 w-24 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-right text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// Admin-only counter: sells supplies that have a sale price. The backend checks stock and writes the sale.
export function PuestoScreen() {
  const queryClient = useQueryClient();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<PickerCustomer | null>(null);
  const [done, setDone] = useState<{ totalCents: number } | null>(null);

  const supplies = useQuery({
    queryKey: ["supplies"],
    queryFn: async () => {
      const list = await apiJson<SupplyForSale[]>("/api/supplies");
      return list.filter((s) => s.salePriceCents !== null);
    },
  });

  const lines = useMemo(() => {
    return (supplies.data ?? [])
      .map((supply) => {
        const quantity = parseQuantity(quantities[supply.id] ?? "");
        if (quantity === null || quantity <= 0) return null;
        return { supply, quantity, lineTotalCents: Math.round((supply.salePriceCents ?? 0) * quantity) };
      })
      .filter((line): line is NonNullable<typeof line> => line !== null);
  }, [supplies.data, quantities]);

  const totalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);

  const sell = useMutation({
    mutationFn: async () => {
      const response = await apiFetch("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          paymentMethod: payment,
          lines: lines.map((line) => ({ supplyId: line.supply.id, quantity: line.quantity })),
          ...(payment === "account" && customer ? { customerId: customer.id } : {}),
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo registrar la venta.");
      }
      return (await response.json()) as { id: string; totalCents: number };
    },
    onSuccess: async (result) => {
      setError(null);
      setQuantities({});
      setDone({ totalCents: result.totalCents });
      await queryClient.invalidateQueries({ queryKey: ["supplies"] });
      await queryClient.invalidateQueries({ queryKey: ["cashCurrent"] });
      await queryClient.invalidateQueries({ queryKey: ["customerBalance"] });
      await queryClient.invalidateQueries({ queryKey: ["sales"] });
    },
    onError: (err) => {
      setDone(null);
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar la venta.");
    },
  });

  function setQuantity(id: string, value: string) {
    setDone(null);
    setQuantities((current) => ({ ...current, [id]: value }));
  }

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-6 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="flex flex-col gap-4">
        <h1 className="text-headline-lg text-on-surface">Puesto de ventas</h1>

        {supplies.isPending && <LoadingState />}
        {supplies.isError && (
          <p role="alert" className="text-body-sm text-error">
            No se pudieron cargar los insumos.
          </p>
        )}
        {supplies.data && supplies.data.length === 0 && (
          <p className="text-body-md text-on-surface-variant">
            Ningún insumo tiene precio de venta. Cargalo desde la ficha del insumo en Stock.
          </p>
        )}

        <ul aria-label="Insumos en venta" className="flex flex-col gap-2.5">
          {supplies.data?.map((supply) => {
            const outOfStock = supply.stockQuantity <= 0;
            return (
              <li
                key={supply.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-body-lg font-semibold text-on-surface">{supply.name}</span>
                  <span className="text-body-sm text-on-surface-variant">
                    {formatMoney(supply.salePriceCents ?? 0)} por {supply.unit === "cm" ? "cm" : "unidad"} · stock {formatQuantity(supply.stockQuantity)}
                  </span>
                </div>
                <label className="flex items-center gap-2 text-label-lg text-on-surface-variant">
                  Cantidad
                  <input
                    inputMode="decimal"
                    aria-label={`Cantidad de ${supply.name}`}
                    value={quantities[supply.id] ?? ""}
                    disabled={outOfStock}
                    placeholder={outOfStock ? "Sin stock" : "0"}
                    onChange={(e) => setQuantity(supply.id, e.target.value)}
                    className={FIELD}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-col gap-5 lg:sticky lg:top-6">
      <section aria-label="Cobro" className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-card">
        <h2 className="text-headline-sm font-semibold text-on-surface">Cobro</h2>

        {lines.length === 0 ? (
          <p className="text-body-md text-on-surface-variant">Cargá una cantidad para armar la venta.</p>
        ) : (
          <ul aria-label="Detalle de la venta" className="flex flex-col gap-1.5">
            {lines.map((line) => (
              <li key={line.supply.id} className="flex justify-between gap-3 text-body-md text-on-surface">
                <span>
                  {line.supply.name} × {formatQuantity(line.quantity)}
                </span>
                <span>{formatMoney(line.lineTotalCents)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between border-t border-outline-variant/40 pt-3">
          <span className="text-label-lg text-on-surface-variant">Total</span>
          <span className="text-headline-sm font-semibold text-on-surface">{formatMoney(totalCents)}</span>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="puesto-pago" className="text-label-lg text-on-surface">
            Forma de pago
          </label>
          <select
            id="puesto-pago"
            value={payment}
            onChange={(e) => setPayment(e.target.value as PaymentMethod)}
            className="h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface"
          >
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((method) => (
              <option key={method} value={method}>
                {PAYMENT_LABELS[method]}
              </option>
            ))}
          </select>
        </div>

        {payment === "account" && <CustomerPicker label="Cliente" selected={customer} onSelect={setCustomer} />}

        {error && (
          <p role="alert" className="text-body-sm text-error">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="text-body-sm text-on-surface">
            Venta registrada por {formatMoney(done.totalCents)}.
          </p>
        )}

        <button
          type="button"
          disabled={lines.length === 0 || sell.isPending || (payment === "account" && !customer)}
          onClick={() => sell.mutate()}
          className="min-h-11 rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
        >
          {sell.isPending ? "Cobrando..." : "Cobrar"}
        </button>
      </section>
      <DebtPaymentForm />
      </div>
    </div>
  );
}
