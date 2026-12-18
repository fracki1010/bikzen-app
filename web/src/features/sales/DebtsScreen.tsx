import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { LoadingState } from "../../components/LoadingState";

interface DebtorRow {
  id: string;
  name: string;
  phone: string;
  balanceCents: number;
}

type DebtMethod = "cash" | "transfer" | "mercadopago";

const METHOD_LABELS: Record<DebtMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
};

// Customers who owe money on their account. Each row opens a compact card to register a payment.
export function DebtsScreen() {
  const queryClient = useQueryClient();
  const debtors = useQuery({
    queryKey: ["customerBalances"],
    queryFn: () => apiJson<DebtorRow[]>("/api/customers/balances"),
  });

  // Collections go through the cash drawer: they are refused while it is closed, so the screen says so first.
  const cash = useQuery({
    queryKey: ["cashCurrent"],
    queryFn: () => apiJson<{ session: { id: string } } | null>("/api/cash/current"),
  });
  const cashClosed = cash.isSuccess && cash.data === null;

  const [openId, setOpenId] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<Record<string, DebtMethod>>({});
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState(false);

  const pay = useMutation({
    mutationFn: async (customer: DebtorRow) => {
      const amountCents = parseMoneyToCents(amounts[customer.id] ?? "");
      if (amountCents === null || amountCents <= 0) {
        throw new ApiRequestError(400, "UNKNOWN", "Ingresá un monto válido.");
      }
      const response = await apiFetch(`/api/customers/${customer.id}/payments`, {
        method: "POST",
        body: JSON.stringify({ amountCents, method: methods[customer.id] ?? "cash" }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo registrar el pago.");
      }
    },
    onSuccess: async (_result, customer) => {
      setError(null);
      setAmounts((current) => ({ ...current, [customer.id]: "" }));
      setOpenId(null);
      setToast(true);
      setTimeout(() => setToast(false), 2500);
      await Promise.all(
        [["customerBalances"], ["cashCurrent"], ["cashSessions"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar el pago."),
  });

  return (
    <main className="max-w-md mx-auto px-4 pt-5 pb-6">
      <div className="mb-5">
        <h1 className="font-headline-md text-headline-md text-on-surface">Deudas de clientes</h1>
      </div>

      {debtors.isPending && <LoadingState />}
      {debtors.isError && (
        <p role="alert" className="text-body-sm text-error">
          No se pudieron cargar las deudas.
        </p>
      )}
      {error && (
        <p role="alert" className="text-body-sm text-error mb-3">
          {error}
        </p>
      )}
      {debtors.data?.length === 0 && <p className="text-body-md text-on-surface-variant">Ningún cliente tiene deudas.</p>}

      <div className="space-y-3" id="debts-list">
        {debtors.data?.map((customer) => {
          const open = openId === customer.id;
          const method = methods[customer.id] ?? "cash";
          return (
            <div
              key={customer.id}
              className={`bg-surface-container-lowest rounded-lg p-4 outline outline-1 ${
                open ? "outline-primary/30" : "outline-outline-variant/40"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-body-lg text-body-lg font-semibold text-on-surface truncate">{customer.name}</p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">{customer.phone}</p>
                  <p className="font-body-md text-body-md font-bold text-on-surface mt-1.5">{formatMoney(customer.balanceCents)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : customer.id)}
                  className={
                    open
                      ? "shrink-0 min-h-[44px] px-4 rounded-lg bg-surface-container-high text-on-surface font-label-lg text-label-lg active:scale-95 transition-transform duration-150"
                      : "shrink-0 min-h-[44px] px-4 rounded-lg bg-secondary-container text-on-secondary-container font-label-lg text-label-lg hover:bg-surface-container-high active:scale-95 transition-transform duration-150"
                  }
                >
                  {open ? "Cerrar" : "Cobrar"}
                </button>
              </div>

              {open && (
                <div className="mt-4 pt-4 bg-surface-container-low -mx-4 -mb-4 px-4 pb-4 rounded-b-lg">
                  <div className="space-y-3">
                    <div>
                      <label className="block font-label-md text-label-md text-on-surface-variant mb-1" htmlFor={`monto-${customer.id}`}>
                        Monto
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-body-md text-body-md text-on-surface-variant">$</span>
                        <input
                          id={`monto-${customer.id}`}
                          inputMode="decimal"
                          placeholder="0,00"
                          value={amounts[customer.id] ?? ""}
                          onChange={(e) => setAmounts((current) => ({ ...current, [customer.id]: e.target.value }))}
                          className="w-full min-h-[44px] pl-7 pr-3 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-label-md text-label-md text-on-surface-variant mb-1" htmlFor={`forma-${customer.id}`}>
                        Forma de pago
                      </label>
                      <select
                        id={`forma-${customer.id}`}
                        value={method}
                        onChange={(e) => setMethods((current) => ({ ...current, [customer.id]: e.target.value as DebtMethod }))}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                      >
                        {(Object.keys(METHOD_LABELS) as DebtMethod[]).map((m) => (
                          <option key={m} value={m}>
                            {METHOD_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </div>
                    {cashClosed && (
                      <p role="alert" className="text-body-sm text-error">
                        La caja está cerrada. Abrila en Caja para registrar cobros.
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={pay.isPending || cashClosed}
                      onClick={() => pay.mutate(customer)}
                      className="w-full min-h-[44px] rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg active:scale-95 transition-transform duration-150 disabled:opacity-50"
                    >
                      Registrar pago
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-6 text-center font-body-sm text-body-sm text-on-surface-variant">
        Los pagos registrados se descuentan automáticamente del saldo pendiente.
      </p>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-4 py-2.5 rounded-lg shadow-sm font-label-lg text-label-lg whitespace-nowrap"
        >
          Pago registrado correctamente
        </div>
      )}
    </main>
  );
}
