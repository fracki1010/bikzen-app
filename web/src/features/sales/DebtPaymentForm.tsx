import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { CustomerPicker, type PickerCustomer } from "./CustomerPicker";

type DebtMethod = "cash" | "transfer" | "mercadopago";

const DEBT_METHODS: Record<DebtMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
};

const INPUT =
  "h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// "Cobrar deuda": registers a customer payment against their account balance.
export function DebtPaymentForm() {
  const queryClient = useQueryClient();
  const [customer, setCustomer] = useState<PickerCustomer | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<DebtMethod>("cash");
  const [error, setError] = useState<string | null>(null);
  const [doneCents, setDoneCents] = useState<number | null>(null);

  const amountCents = parseMoneyToCents(amount);
  const valid = customer !== null && amountCents !== null && amountCents > 0;

  const pay = useMutation({
    mutationFn: () =>
      apiJson<{ id: string }>(`/api/customers/${customer?.id}/payments`, {
        method: "POST",
        body: JSON.stringify({ amountCents, method }),
      }),
    onSuccess: async () => {
      setError(null);
      setDoneCents(amountCents);
      setAmount("");
      await Promise.all(
        [["customerBalance"], ["cashSessions"], ["cashCurrent"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    onError: (err) => {
      setDoneCents(null);
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar el pago.");
    },
  });

  return (
    <section aria-label="Cobrar deuda" className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-sm ring-1 ring-outline-variant/30">
      <h2 className="text-headline-sm font-semibold text-on-surface">Cobrar deuda</h2>
      <CustomerPicker
        label="Cliente de la deuda"
        selected={customer}
        onSelect={(next) => {
          setDoneCents(null);
          setCustomer(next);
        }}
      />
      <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
        Monto a cobrar
        <input
          inputMode="decimal"
          value={amount}
          placeholder="0,00"
          onChange={(e) => {
            setDoneCents(null);
            setAmount(e.target.value);
          }}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
        Forma de cobro
        <select value={method} onChange={(e) => setMethod(e.target.value as DebtMethod)} className={INPUT}>
          {(Object.keys(DEBT_METHODS) as DebtMethod[]).map((m) => (
            <option key={m} value={m}>
              {DEBT_METHODS[m]}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
      {doneCents !== null && (
        <p role="status" className="text-body-sm text-on-surface">
          Pago registrado por {formatMoney(doneCents)}.
        </p>
      )}
      <button
        type="button"
        disabled={!valid || pay.isPending}
        onClick={() => pay.mutate()}
        className="min-h-11 rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
      >
        {pay.isPending ? "Registrando..." : "Registrar pago"}
      </button>
    </section>
  );
}
