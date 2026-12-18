import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { CashStatusPill } from "./cashUi";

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
  cashPaymentsCents: number;
  expensesCents: number;
  adjustmentsCents: number;
  expectedCents: number;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 text-headline-sm font-semibold text-on-surface tabular-nums transition-colors placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const PRIMARY_BUTTON =
  "min-h-12 w-full rounded-2xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container shadow-sm transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

const SEGMENT = "min-h-11 flex-1 rounded-xl px-3 text-label-lg font-semibold transition-colors";

const QUIET_BUTTON =
  "min-h-12 w-full rounded-2xl bg-surface-container px-4 text-label-lg font-semibold text-on-surface transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

async function failureMessage(response: Response, fallback: string): Promise<never> {
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? fallback);
}

// Signed amount for a breakdown line: "+ $ 5.000,00" or "− $ 400,00".
const signed = (cents: number, sign: "+" | "−") => `${sign} ${formatMoney(Math.abs(cents))}`;

function BreakdownLine({ label, value, tone }: { label: string; value: string; tone: "in" | "out" }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-body-md text-on-surface-variant">{label}</span>
      <span className={`text-body-md font-semibold tabular-nums ${tone === "out" ? "text-error" : "text-on-surface"}`}>{value}</span>
    </li>
  );
}

// Live difference while counting: what the drawer holds versus what the system expects.
function CountPreview({ countedCents, expectedCents }: { countedCents: number; expectedCents: number }) {
  const diff = countedCents - expectedCents;
  if (diff === 0) {
    return <p className="text-body-sm font-semibold text-on-surface">Cuadra con lo esperado.</p>;
  }
  return (
    <p className={`text-body-sm font-semibold ${diff > 0 ? "text-on-surface" : "text-error"}`}>
      {diff > 0 ? `Sobran ${formatMoney(diff)}` : `Faltan ${formatMoney(-diff)}`}
    </p>
  );
}

// Admin cash drawer: opens a session with the starting cash, and closes it with the counted amount.
export function CashPanel() {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<CashSession | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<"in" | "out">("in");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustError, setAdjustError] = useState<string | null>(null);

  const current = useQuery({
    queryKey: ["cashCurrent"],
    queryFn: () => apiJson<CurrentCash | null>("/api/cash/current"),
  });

  const pending = useQuery({
    queryKey: ["cashPending"],
    queryFn: () => apiJson<PendingExpense[]>("/api/cash/expenses/pending"),
  });

  // Also refreshes the session list and any open session detail, which share the same movements.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["cashCurrent"] }),
      queryClient.invalidateQueries({ queryKey: ["cashPending"] }),
      queryClient.invalidateQueries({ queryKey: ["cashSessions"] }),
      queryClient.invalidateQueries({ queryKey: ["cashSession"] }),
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

  const adjust = useMutation({
    mutationFn: async (input: { direction: "in" | "out"; amountCents: number; reason: string }) => {
      const response = await apiFetch("/api/cash/adjustments", { method: "POST", body: JSON.stringify(input) });
      if (!response.ok) await failureMessage(response, "No se pudo registrar el ajuste.");
    },
    onSuccess: async () => {
      setAdjustError(null);
      setAdjustAmount("");
      setAdjustReason("");
      await refresh();
    },
    onError: (err) => setAdjustError(err instanceof ApiRequestError ? err.message : "No se pudo registrar el ajuste."),
  });

  function submitAdjustment(event: React.FormEvent) {
    event.preventDefault();
    const cents = parseMoneyToCents(adjustAmount);
    const reason = adjustReason.trim();
    if (cents === null || cents <= 0) {
      setAdjustError("Ingresá un monto mayor a cero.");
      return;
    }
    if (reason === "") {
      setAdjustError("Escribí el motivo del ajuste.");
      return;
    }
    adjust.mutate({ direction: adjustDirection, amountCents: cents, reason });
  }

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
  const typedCents = amount.trim() === "" ? null : parseMoneyToCents(amount);
  const expected = current.data?.expectedCents ?? null;

  return (
    <section aria-label="Caja" className="flex flex-col gap-5 rounded-2xl bg-surface-container-lowest p-5 shadow-card">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-headline-sm font-semibold text-on-surface">Caja</h2>
        {!current.isPending && !current.isError && <CashStatusPill open={session !== null} />}
      </header>

      {current.isPending && <p className="text-body-sm text-on-surface-variant">Cargando caja...</p>}
      {current.isError && (
        <p role="alert" className="text-body-sm text-error">
          No se pudo cargar la caja.
        </p>
      )}

      {current.data && (
        <div className="flex flex-col gap-1 rounded-xl bg-surface-container p-4">
          <span className="text-label-md text-on-surface-variant">Debería haber en el cajón</span>
          <span
            className={`text-headline-lg font-bold tabular-nums ${current.data.expectedCents < 0 ? "text-error" : "text-on-surface"}`}
          >
            {formatMoney(current.data.expectedCents)}
          </span>
          {current.data.expectedCents < 0 && (
            <span className="text-body-sm text-error">Los egresos superan el efectivo de esta sesión.</span>
          )}
        </div>
      )}

      {current.data && (
        <ul aria-label="Desglose de caja" className="flex flex-col divide-y divide-outline-variant/30">
          <BreakdownLine label="Inicial" value={formatMoney(current.data.session.openingCents)} tone="in" />
          <BreakdownLine label="Ventas en efectivo" value={signed(current.data.cashSalesCents, "+")} tone="in" />
          <BreakdownLine label="Cobros de deuda en efectivo" value={signed(current.data.cashPaymentsCents, "+")} tone="in" />
          <BreakdownLine label="Egresos (compras)" value={signed(current.data.expensesCents, "−")} tone="out" />
          <BreakdownLine
            label="Ajustes"
            value={
              current.data.adjustmentsCents < 0
                ? signed(current.data.adjustmentsCents, "−")
                : signed(current.data.adjustmentsCents, "+")
            }
            tone={current.data.adjustmentsCents < 0 ? "out" : "in"}
          />
        </ul>
      )}

      {current.data === null && (
        <p className="text-body-md text-on-surface-variant">La caja está cerrada. Abrila para empezar a vender.</p>
      )}

      {pending.data && pending.data.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-label-lg text-on-surface">Egresos pendientes ({pending.data.length})</h3>
          <ul aria-label="Egresos pendientes" className="flex flex-col gap-2">
            {pending.data.map((expense) => (
              <li
                key={expense.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-surface-container p-3.5 text-body-md text-on-surface"
              >
                <span className="flex flex-col">
                  <span className="font-semibold tabular-nums">{formatMoney(expense.amountCents)}</span>
                  <span className="text-body-sm text-on-surface-variant">
                    {new Date(expense.createdAt).toLocaleDateString("es-AR")}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={!session || assign.isPending}
                  onClick={() => assign.mutate(expense.id)}
                  className="min-h-11 shrink-0 rounded-full bg-surface-container-high px-4 text-label-lg font-semibold text-on-surface disabled:opacity-50"
                >
                  Asignar
                </button>
              </li>
            ))}
          </ul>
          {!session && <p className="text-body-sm text-on-surface-variant">Abrí la caja para asignarlos.</p>}
        </div>
      )}

      {closed && (
        <p role="status" className="rounded-xl bg-surface-container p-4 text-body-sm text-on-surface">
          Caja cerrada. Contado {formatMoney(closed.countedCents ?? 0)}, esperado {formatMoney(closed.expectedCents ?? 0)}.
          Diferencia {formatMoney(closed.differenceCents ?? 0)}.
        </p>
      )}

      {session && (
        <form
          onSubmit={submitAdjustment}
          noValidate
          aria-label="Registrar ajuste"
          className="flex flex-col gap-3 rounded-xl bg-surface-container p-4"
        >
          <h3 className="text-label-lg text-on-surface">Ajuste de caja</h3>
          <div role="radiogroup" aria-label="Tipo de ajuste" className="flex gap-2">
            {(["in", "out"] as const).map((direction) => {
              const checked = adjustDirection === direction;
              return (
                <button
                  key={direction}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => setAdjustDirection(direction)}
                  className={`${SEGMENT} ${
                    checked ? "bg-primary-container text-on-primary-container" : "bg-surface-container-lowest text-on-surface"
                  }`}
                >
                  {direction === "in" ? "Ingreso" : "Egreso"}
                </button>
              );
            })}
          </div>
          <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
            Monto
            <input
              inputMode="decimal"
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              placeholder="0,00"
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
            Motivo
            <input
              maxLength={120}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Ej. Cambio para el cajón"
              className={FIELD}
            />
          </label>
          {adjustError && (
            <p role="alert" className="text-body-sm text-error">
              {adjustError}
            </p>
          )}
          <button type="submit" disabled={adjust.isPending} className={QUIET_BUTTON}>
            {adjust.isPending ? "Registrando..." : "Registrar ajuste"}
          </button>
        </form>
      )}

      {!current.isPending && !current.isError && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <label htmlFor="caja-monto" className="text-label-lg text-on-surface">
              {session ? "Contar el efectivo" : "Efectivo inicial"}
            </label>
            <input
              id="caja-monto"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
              className={FIELD}
            />
            {session && typedCents !== null && expected !== null && (
              <CountPreview countedCents={typedCents} expectedCents={expected} />
            )}
          </div>
          {error && (
            <p role="alert" className="text-body-sm text-error">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={session ? QUIET_BUTTON : PRIMARY_BUTTON}>
            {session ? "Cerrar caja" : "Abrir caja"}
          </button>
        </form>
      )}
    </section>
  );
}
