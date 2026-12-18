import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney } from "../catalog/money";
import { parseQuantity, formatQuantity } from "../../lib/quantity";
import { LoadingState } from "../../components/LoadingState";
import { CustomerPicker, type PickerCustomer } from "./CustomerPicker";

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

// shortcut: search runs over the supplies loaded in memory; past a few hundred supplies, query the server by name.
const SEARCH_LIMIT = 20;

// Admin-only counter: search a supply, add it to the sale, set the quantity, pick the customer, charge.
// The backend checks stock and writes the sale.
export function PuestoScreen() {
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const [cart, setCart] = useState<Record<string, string>>({});
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [customer, setCustomer] = useState<PickerCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ totalCents: number } | null>(null);

  const supplies = useQuery({
    queryKey: ["supplies"],
    queryFn: async () => {
      const list = await apiJson<SupplyForSale[]>("/api/supplies");
      return list.filter((s) => s.salePriceCents !== null);
    },
  });

  const byId = useMemo(() => new Map((supplies.data ?? []).map((s) => [s.id, s])), [supplies.data]);

  const results = useMemo(() => {
    const text = term.trim().toLowerCase();
    if (text === "") return [];
    return (supplies.data ?? []).filter((s) => s.name.toLowerCase().includes(text)).slice(0, SEARCH_LIMIT);
  }, [supplies.data, term]);

  const lines = useMemo(() => {
    return Object.entries(cart).flatMap(([id, text]) => {
      const supply = byId.get(id);
      const quantity = parseQuantity(text);
      if (!supply || quantity === null || quantity <= 0) return [];
      return [{ supply, quantity, lineTotalCents: Math.round((supply.salePriceCents ?? 0) * quantity) }];
    });
  }, [cart, byId]);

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
      setCart({});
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

  function addSupply(id: string) {
    setDone(null);
    setCart((current) => ({ ...current, [id]: current[id] ?? "1" }));
  }

  function setQuantity(id: string, text: string) {
    setDone(null);
    setCart((current) => ({ ...current, [id]: text }));
  }

  function step(id: string, delta: number) {
    const current = parseQuantity(cart[id] ?? "") ?? 0;
    setQuantity(id, String(Math.max(1, current + delta)));
  }

  function removeSupply(id: string) {
    setDone(null);
    setCart((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  const chargeDisabled = lines.length === 0 || sell.isPending || (payment === "account" && !customer);

  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pt-5 pb-28">
      <div className="flex flex-col gap-5">
        <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Puesto de ventas</h1>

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

        <section aria-label="Buscar productos" className="flex flex-col gap-3">
          <div className="relative">
            <span
              aria-hidden="true"
              className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[20px] text-outline"
            >
              search
            </span>
            <input
              type="search"
              aria-label="Buscar repuesto o servicio"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Buscar repuesto o servicio..."
              className="h-12 w-full rounded-xl border border-outline-variant bg-surface-container-lowest pr-4 pl-10 text-body-lg text-on-surface shadow-sm placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          {term.trim() !== "" && results.length === 0 && (
            <p className="text-body-md text-on-surface-variant">Sin resultados para la búsqueda.</p>
          )}
          {results.length > 0 && (
            <ul aria-label="Resultados de búsqueda" className="flex flex-col gap-2.5">
              {results.map((supply) => {
                const outOfStock = supply.stockQuantity <= 0;
                return (
                  <li
                    key={supply.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-3.5 shadow-sm"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-body-lg font-semibold text-on-surface">{supply.name}</span>
                      <span className="text-body-sm text-on-surface-variant">
                        {formatMoney(supply.salePriceCents ?? 0)} · Stock: {formatQuantity(supply.stockQuantity)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addSupply(supply.id)}
                      className="min-h-11 shrink-0 rounded-xl bg-secondary-container px-4 text-label-lg font-semibold text-on-secondary-container transition-transform duration-150 active:scale-95 disabled:opacity-50"
                    >
                      {outOfStock ? "Sin stock" : "Agregar"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-label="Venta"
          className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-sm ring-1 ring-outline-variant/30"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-headline-sm font-semibold text-on-surface">Venta</h2>
            <span className="rounded-full bg-secondary-container px-2.5 py-0.5 text-label-md font-medium text-on-secondary-container">
              {lines.length === 1 ? "1 ítem" : `${lines.length} ítems`}
            </span>
          </div>

          {lines.length === 0 ? (
            <p className="text-body-md text-on-surface-variant">Buscá un producto para agregarlo.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant/30">
              {lines.map((line) => (
                <li key={line.supply.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-body-lg font-semibold text-on-surface">{line.supply.name}</span>
                      <span className="text-body-sm text-on-surface-variant">
                        {formatMoney(line.supply.salePriceCents ?? 0)} c/u
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Quitar ${line.supply.name}`}
                      onClick={() => removeSupply(line.supply.id)}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-on-surface-variant transition-colors hover:bg-surface-container hover:text-error"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                        delete
                      </span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Disminuir cantidad de ${line.supply.name}`}
                        onClick={() => step(line.supply.id, -1)}
                        className="flex size-11 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface transition-colors active:bg-surface-container"
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                          remove
                        </span>
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        aria-label={`Cantidad de ${line.supply.name}`}
                        value={cart[line.supply.id] ?? ""}
                        onChange={(e) => setQuantity(line.supply.id, e.target.value)}
                        className="h-11 w-14 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-center text-body-lg font-semibold text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                      />
                      <button
                        type="button"
                        aria-label={`Aumentar cantidad de ${line.supply.name}`}
                        onClick={() => step(line.supply.id, 1)}
                        className="flex size-11 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface transition-colors active:bg-surface-container"
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                          add
                        </span>
                      </button>
                    </div>
                    <span className="text-body-lg font-bold text-on-surface">{formatMoney(line.lineTotalCents)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-label="Cliente"
          className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-sm ring-1 ring-outline-variant/30"
        >
          <h2 className="text-headline-sm font-semibold text-on-surface">Cliente</h2>
          <CustomerPicker label="Cliente" selected={customer} onSelect={setCustomer} />
        </section>

        <section
          aria-label="Cobro"
          className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-sm ring-1 ring-outline-variant/30"
        >
          <h2 className="text-headline-sm font-semibold text-on-surface">Cobro</h2>
          <div className="flex items-center justify-between border-b border-outline-variant/40 pb-3">
            <span className="text-headline-sm font-semibold text-on-surface">Total</span>
            <span className="text-headline-md font-bold text-on-surface">{formatMoney(totalCents)}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="puesto-pago" className="text-label-lg text-on-surface">
              Forma de pago
            </label>
            <select
              id="puesto-pago"
              value={payment}
              onChange={(e) => setPayment(e.target.value as PaymentMethod)}
              className="h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_LABELS[method]}
                </option>
              ))}
            </select>
            <p className="text-body-sm text-on-surface-variant">Requiere un cliente seleccionado.</p>
          </div>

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
            disabled={chargeDisabled}
            onClick={() => sell.mutate()}
            className="min-h-11 w-full rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
          >
            {sell.isPending ? "Cobrando..." : "Cobrar"}
          </button>
        </section>
      </div>
    </div>
  );
}
