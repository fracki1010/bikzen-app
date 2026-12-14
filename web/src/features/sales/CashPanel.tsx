import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";

interface CashSession {
  id: string;
  status: "open" | "closed";
  openingCents: number;
  countedCents: number | null;
  expectedCents: number | null;
  differenceCents: number | null;
}

interface PendingExpense {
  id: string;
  amountCents: number;
  createdAt: string;
}

interface CurrentCash {
  session: CashSession;
  cashSalesCents: number;
  expensesCents: number;
  expectedCents: number;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const BUTTON =
  "min-h-11 w-full rounded-xl px-4 text-label-lg font-semibold transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

async function failureMessage(response: Response, fallback: string): Promise<never> {
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? fallback);
}

// Admin cash drawer: opens a session with the starting cash, and closes it with the counted amount.
export function CashPanel() {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<CashSession | null>(null);

  const current = useQuery({
    queryKey: ["cashCurrent"],
    queryFn: () => apiJson<CurrentCash | null>("/api/cash/current"),
  });

  const pending = useQuery({
    queryKey: ["cashPending"],
    queryFn: () => apiJson<PendingExpense[]>("/api/cash/expenses/pending"),
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["cashCurrent"] }),
      queryClient.invalidateQueries({ queryKey: ["cashPending"] }),
    ]);

  const assign = useMutation({
    mutationFn: async (expenseId: string) => {
      const response = await apiFetch(`/api/cash/expenses/${expenseId}/assign`, { method: "POST" });
      if (!response.ok) await failureMessage(response, "No se pudo asignar el egreso.");
    },
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo asignar el egreso."),
  });

  const open = useMutation({
    mutationFn: async (openingCents: number) => {
      const response = await apiFetch("/api/cash/sessions", { method: "POST", body: JSON.stringify({ openingCents }) });
      if (!response.ok) await failureMessage(response, "No se pudo abrir la caja.");
    },
    onSuccess: async () => {
      setError(null);
      setClosed(null);
      setAmount("");
      await refresh();
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo abrir la caja."),
  });

  const close = useMutation({
    mutationFn: async (countedCents: number) => {
      const response = await apiFetch("/api/cash/close", { method: "POST", body: JSON.stringify({ countedCents }) });
      if (!response.ok) await failureMessage(response, "No se pudo cerrar la caja.");
      return (await response.json()) as CashSession;
    },
    onSuccess: async (session) => {
      setError(null);
      setAmount("");
      await refresh();
      setClosed(session);
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo cerrar la caja."),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const cents = parseMoneyToCents(amount);
    if (cents === null) {
      setError("Ingresá un monto válido, por ejemplo 1.000,00.");
      return;
    }
    if (current.data) close.mutate(cents);
    else open.mutate(cents);
  }

  const busy = open.isPending || close.isPending;
  const session = current.data?.session ?? null;

  return (
    <section aria-label="Caja" className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-card">
      <h2 className="text-headline-sm font-semibold text-on-surface">Caja</h2>

      {current.isPending && <p className="text-body-sm text-on-surface-variant">Cargando caja...</p>}
      {current.isError && (
        <p role="alert" className="text-body-sm text-error">
          No se pudo cargar la caja.
        </p>
      )}

      {current.data && (
        <dl className="grid grid-cols-2 gap-2 text-body-md">
          <dt className="text-on-surface-variant">Inicial</dt>
          <dd className="text-right text-on-surface">{formatMoney(current.data.session.openingCents)}</dd>
          <dt className="text-on-surface-variant">Ventas en efectivo</dt>
          <dd className="text-right text-on-surface">{formatMoney(current.data.cashSalesCents)}</dd>
          <dt className="text-on-surface-variant">Egresos (compras)</dt>
          <dd className="text-right text-on-surface">{formatMoney(current.data.expensesCents)}</dd>
          <dt className="text-on-surface-variant">Debería haber</dt>
          <dd className="text-right font-semibold text-on-surface">{formatMoney(current.data.expectedCents)}</dd>
        </dl>
      )}

      {current.data === null && (
        <p className="text-body-md text-on-surface-variant">La caja está cerrada. Abrila para empezar a vender.</p>
      )}

      {pending.data && pending.data.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-label-lg text-on-surface">Egresos pendientes ({pending.data.length})</h3>
          <ul aria-label="Egresos pendientes" className="flex flex-col gap-2">
            {pending.data.map((expense) => (
              <li key={expense.id} className="flex flex-wrap items-center justify-between gap-2 text-body-md text-on-surface">
                <span>
                  {formatMoney(expense.amountCents)} · {new Date(expense.createdAt).toLocaleDateString("es-AR")}
                </span>
                <button
                  type="button"
                  disabled={!session || assign.isPending}
                  onClick={() => assign.mutate(expense.id)}
                  className="min-h-11 rounded-lg px-3 text-label-lg text-primary disabled:opacity-50"
                >
                  Asignar a esta caja
                </button>
              </li>
            ))}
          </ul>
          {!session && <p className="text-body-sm text-on-surface-variant">Abrí la caja para asignarlos.</p>}
        </div>
      )}

      {closed && (
        <p role="status" className="text-body-sm text-on-surface">
          Caja cerrada. Contado {formatMoney(closed.countedCents ?? 0)}, esperado {formatMoney(closed.expectedCents ?? 0)}. Diferencia{" "}
          {formatMoney(closed.differenceCents ?? 0)}.
        </p>
      )}

      {!current.isPending && !current.isError && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="caja-monto" className="text-label-lg text-on-surface">
              {session ? "Efectivo contado" : "Efectivo inicial"}
            </label>
            <input
              id="caja-monto"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
              className={FIELD}
            />
          </div>
          {error && (
            <p role="alert" className="text-body-sm text-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className={`${BUTTON} ${session ? "text-on-surface-variant hover:bg-surface-container" : "bg-primary-container text-on-primary-container"}`}
          >
            {session ? "Cerrar caja" : "Abrir caja"}
          </button>
        </form>
      )}
    </section>
  );
}
