import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { LoadingState } from "../../components/LoadingState";
import { Drawer } from "../../components/Drawer";
import { SplitPaymentEditor } from "./SplitPaymentEditor";
import { splitState, type PaymentRow } from "./splitPayments";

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

// Customers who owe money on their account. "Cobrar" opens a drawer to register the payment.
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
  const selected = debtors.data?.find((customer) => customer.id === openId) ?? null;
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<Record<string, DebtMethod>>({});
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [splitRows, setSplitRows] = useState<PaymentRow[]>([{ method: "cash", amount: "" }]);
  const closeDrawer = useCallback(() => {
    setOpenId(null);
    setError(null);
    setSplitting(false);
    setSplitRows([{ method: "cash", amount: "" }]);
  }, []);

  // In split mode the total is the sum of the parts, so the parts alone decide the payment.
  const splitTotalCents = splitRows.reduce((sum, row) => sum + (parseMoneyToCents(row.amount) ?? 0), 0);
  const splitParts = splitState(splitRows, splitTotalCents).parts;

  const pay = useMutation({
    mutationFn: async (customer: DebtorRow) => {
      let body: { amountCents: number; method: DebtMethod } | { payments: { method: string; amountCents: number }[] };
      if (splitting) {
        if (splitParts === null) throw new ApiRequestError(400, "UNKNOWN", "Revisá las partes del pago.");
        body = { payments: splitParts };
      } else {
        const amountCents = parseMoneyToCents(amounts[customer.id] ?? "");
        if (amountCents === null || amountCents <= 0) {
          throw new ApiRequestError(400, "UNKNOWN", "Ingresá un monto válido.");
        }
        body = { amountCents, method: methods[customer.id] ?? "cash" };
      }
      const response = await apiFetch(`/api/customers/${customer.id}/payments`, {
        method: "POST",
        body: JSON.stringify({ ...body, origin: "debts" }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
        if (body?.code === "DEBT_ALREADY_PAID") {
          void queryClient.invalidateQueries({ queryKey: ["customerBalances"] });
          throw new ApiRequestError(response.status, body.code, "El cliente debe menos que ese monto. Revisá su saldo.");
        }
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo registrar el pago.");
      }
    },
    onSuccess: async (_result, customer) => {
      setError(null);
      setAmounts((current) => ({ ...current, [customer.id]: "" }));
      setSplitting(false);
      setSplitRows([{ method: "cash", amount: "" }]);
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
    <div className="max-w-md mx-auto px-4 pt-5 pb-6 lg:mx-0 lg:max-w-3xl lg:pt-4">
      <div className="mb-5">
        <h1 className="font-headline-md text-headline-md text-on-surface lg:text-headline-lg lg:font-semibold">Deudas de clientes</h1>
      </div>

      {debtors.isPending && <LoadingState />}
      {debtors.isError && (
        <p role="alert" className="text-body-sm text-error">
          No se pudieron cargar las deudas.
        </p>
      )}
      {error && !selected && (
        <p role="alert" className="text-body-sm text-error mb-3">
          {error}
        </p>
      )}
      {debtors.data?.length === 0 && <p className="text-body-md text-on-surface-variant">Ningún cliente tiene deudas.</p>}

      <div className="space-y-3" id="debts-list">
        {debtors.data?.map((customer) => {
          return (
            <div key={customer.id} className="bg-surface-container-lowest rounded-lg p-4 outline outline-1 outline-outline-variant/40">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-body-lg text-body-lg font-semibold text-on-surface truncate">{customer.name}</p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">{customer.phone}</p>
                  <p className="font-body-md text-body-md font-bold text-on-surface mt-1.5">{formatMoney(customer.balanceCents)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setOpenId(customer.id);
                  }}
                  className="shrink-0 min-h-[44px] px-4 rounded-lg bg-primary-container text-on-primary-container font-label-lg text-label-lg active:scale-95 transition-transform duration-150"
                >
                  Cobrar
                </button>
              </div>

            </div>
          );
        })}
      </div>

      <Drawer open={selected !== null} title={selected ? `Cobrar a ${selected.name}` : ""} onClose={closeDrawer}>
        {selected && (
          <div className="space-y-3">
            <p className="font-body-md text-body-md text-on-surface-variant">
              Saldo pendiente: <span className="font-semibold text-on-surface">{formatMoney(selected.balanceCents)}</span>
            </p>
            {splitting ? (
              <SplitPaymentEditor
                totalCents={splitTotalCents}
                options={(Object.keys(METHOD_LABELS) as DebtMethod[]).map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
                rows={splitRows}
                onChange={setSplitRows}
              />
            ) : (
              <>
                <div>
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-1" htmlFor="debt-amount">
                    Monto
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-body-md text-body-md text-on-surface-variant">$</span>
                    <input
                      id="debt-amount"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={amounts[selected.id] ?? ""}
                      onChange={(e) => setAmounts((current) => ({ ...current, [selected.id]: e.target.value }))}
                      className="w-full min-h-[44px] pl-7 pr-3 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-1" htmlFor="debt-method">
                    Forma de pago
                  </label>
                  <select
                    id="debt-method"
                    value={methods[selected.id] ?? "cash"}
                    onChange={(e) => setMethods((current) => ({ ...current, [selected.id]: e.target.value as DebtMethod }))}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  >
                    {(Object.keys(METHOD_LABELS) as DebtMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => setSplitting((on) => !on)}
              aria-pressed={splitting}
              className="min-h-11 self-start rounded-full px-3 text-label-lg font-semibold text-primary"
            >
              {splitting ? "Cobrar en una sola forma" : "Dividir pago"}
            </button>
            {cashClosed && (
              <p role="alert" className="text-body-sm text-error">
                La caja está cerrada. Abrila en Caja para registrar cobros.
              </p>
            )}
            {error && (
              <p role="alert" className="text-body-sm text-error">
                {error}
              </p>
            )}
            <button
              type="button"
              disabled={pay.isPending || cashClosed || (splitting && splitParts === null)}
              onClick={() => pay.mutate(selected)}
              className="w-full min-h-[44px] rounded-lg bg-primary-container text-on-primary-container font-label-lg text-label-lg active:scale-95 transition-transform duration-150 disabled:opacity-50"
            >
              Registrar pago
            </button>
          </div>
        )}
      </Drawer>

      <p className="mt-6 text-center lg:text-left font-body-sm text-body-sm text-on-surface-variant">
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
    </div>
  );
}
