import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { Drawer } from "../../components/Drawer";
import { AdjustmentForm } from "./AdjustmentForm";
import { CashStatusPill, CHECKED_METHODS, differenceText, MAIN, methodLabel, PAGE_TITLE, SIDE } from "./cashUi";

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
  expectedByMethod?: Record<string, number>;
}

interface CloseBody {
  countedCents: number;
  methodCounts: Record<string, number>;
  note: string;
}

const MAX_NOTE = 300;

const FIELD =
  "h-12 min-h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 text-headline-sm font-semibold text-on-surface tabular-nums transition-colors placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const PRIMARY_BUTTON =
  "min-h-12 w-full rounded-2xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container shadow-sm transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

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
  return <p className={`text-body-sm font-semibold ${diff < 0 ? "text-error" : "text-on-surface"}`}>{differenceText(diff)}</p>;
}

// Admin cash drawer: opens a session with the starting cash, and closes it with the counted amount.
export function CashPanel() {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [received, setReceived] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<CashSession | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [closingOpen, setClosingOpen] = useState(false);
  // Session the typed count belongs to: another device can close it and open a new one meanwhile.
  const [countedSession, setCountedSession] = useState<string | null>(null);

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
      // Left over when another device closed the session first; it must not reach the next closing.
      setReceived({});
      setNote("");
      setClosingOpen(false);
      await refresh();
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo abrir la caja."),
  });

  const close = useMutation({
    mutationFn: async (body: CloseBody) => {
      const response = await apiFetch("/api/cash/close", { method: "POST", body: JSON.stringify(body) });
      if (!response.ok) await failureMessage(response, "No se pudo cerrar la caja.");
      return (await response.json()) as CashSession;
    },
    onSuccess: async (session) => {
      setError(null);
      setAmount("");
      setReceived({});
      setNote("");
      setClosingOpen(false);
      await refresh();
      setClosed(session);
    },
    onError: (err) => {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo cerrar la caja.");
      // It may have been closed already, from another device or by a request whose answer was lost.
      void refresh();
    },
  });

  const closeAdjust = useCallback(() => setAdjustOpen(false), []);
  // What was typed is kept, so dismissing the drawer by mistake loses nothing.
  const dismissClosing = useCallback(() => {
    setError(null);
    setClosingOpen(false);
  }, []);

  function openClosing(sessionId: string) {
    if (countedSession !== sessionId) {
      setAmount("");
      setReceived({});
      setNote("");
      setCountedSession(sessionId);
    }
    setError(null);
    setClosingOpen(true);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const cents = parseMoneyToCents(amount);
    if (cents === null) {
      setError("Ingresá un monto válido, por ejemplo 1000,00.");
      return;
    }
    if (!current.data) {
      open.mutate(cents);
      return;
    }
    // An empty method is left out, so it stays unchecked instead of counting as zero.
    const methodCounts: Record<string, number> = {};
    for (const method of CHECKED_METHODS) {
      const text = (received[method] ?? "").trim();
      if (text === "") continue;
      const methodCents = parseMoneyToCents(text);
      if (methodCents === null) {
        setError(`Ingresá un monto válido en ${methodLabel(method)}, o dejalo vacío.`);
        return;
      }
      methodCounts[method] = methodCents;
    }
    close.mutate({ countedCents: cents, methodCounts, note: note.trim() });
  }

  const busy = open.isPending || close.isPending;
  const session = current.data?.session ?? null;
  const typedCents = amount.trim() === "" ? null : parseMoneyToCents(amount);
  const expected = current.data?.expectedCents ?? null;
  const closingVisible = closingOpen && session !== null && session.id === countedSession;
  const alert = error && (
    <p role="alert" className="text-body-sm text-error">
      {error}
    </p>
  );

  return (
    <section aria-label="Caja" className="flex flex-col gap-5 rounded-2xl bg-surface-container-lowest p-5 shadow-card lg:contents">
      <header className="flex items-center justify-between gap-3 lg:col-span-2 lg:row-start-2 lg:justify-start">
        <h2 className={PAGE_TITLE}>Caja</h2>
        {!current.isPending && !current.isError && <CashStatusPill open={session !== null} />}
      </header>

      <div className={`${MAIN} gap-5 xl:grid xl:grid-cols-2 xl:gap-x-8 xl:*:col-span-2`}>
        {current.isPending && <p className="text-body-sm text-on-surface-variant">Cargando caja...</p>}
        {current.isError && (
          <p role="alert" className="text-body-sm text-error">
            No se pudo cargar la caja.
          </p>
        )}

        {current.data && (
          <div className="flex flex-col gap-1 rounded-xl bg-surface-container p-4 xl:col-span-1! xl:justify-center">
            <span className="text-label-md text-on-surface-variant">Debería haber en el cajón</span>
            <span
              className={`text-headline-lg font-bold tabular-nums ${current.data.expectedCents < 0 ? "text-error" : "text-on-surface"}`}
            >
              {formatMoney(current.data.expectedCents)}
            </span>
            {current.data.expectedCents < 0 && (
              <span className="text-body-sm text-error">Los egresos superan el efectivo de esta sesión.</span>
            )}
            {current.data.expectedByMethod && (
              <div className="mt-3 border-t border-outline-variant/60 pt-3">
                <p id="caja-otros-medios" className="text-label-md text-on-surface-variant">Cobrado por otros medios</p>
                <ul aria-labelledby="caja-otros-medios" className="flex flex-col divide-y divide-outline-variant/60">
                  {CHECKED_METHODS.map((method) => (
                    <BreakdownLine key={method} label={methodLabel(method)} value={formatMoney(current.data?.expectedByMethod?.[method] ?? 0)} tone="in" />
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {current.data && (
          <ul aria-label="Desglose de caja" className="flex flex-col divide-y divide-outline-variant/30 xl:col-span-1!">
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
            <span className="block font-semibold">{differenceText(closed.differenceCents ?? 0)}</span>
          </p>
        )}
      </div>

      <div className={`${SIDE} gap-5 lg:gap-3`}>
        {session && (
          <button
            type="button"
            onClick={() => setAdjustOpen(true)}
            className="min-h-12 w-full rounded-2xl bg-surface-container px-4 text-label-lg font-semibold text-on-surface transition-transform duration-150 active:scale-[0.98]"
          >
            Registrar ajuste
          </button>
        )}

        {session && (
          <button type="button" aria-haspopup="dialog" onClick={() => openClosing(session.id)} className={PRIMARY_BUTTON}>
            Cerrar caja
          </button>
        )}

        {current.data === null && (
          <form onSubmit={submit} noValidate className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <label htmlFor="caja-monto" className="text-label-lg text-on-surface">
                Efectivo inicial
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
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              Abrir caja
            </button>
          </form>
        )}

        {!closingVisible && alert}
      </div>

      <Drawer open={adjustOpen} title="Ajuste de caja" onClose={closeAdjust}>
        <AdjustmentForm onSaved={closeAdjust} />
      </Drawer>

      <Drawer open={closingVisible} title="Cerrar caja" onClose={dismissClosing}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <label htmlFor="caja-contado" className="text-label-lg text-on-surface">
              Contar el efectivo
            </label>
            <input
              id="caja-contado"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
              aria-describedby="caja-contado-esperado"
              className={FIELD}
            />
            {/* The drawer covers the expected cash of the panel. */}
            <p id="caja-contado-esperado" className="text-body-sm text-on-surface-variant">
              Esperado {formatMoney(expected ?? 0)}
            </p>
            {typedCents !== null && expected !== null && <CountPreview countedCents={typedCents} expectedCents={expected} />}
          </div>
          {CHECKED_METHODS.map((method) => {
            const text = received[method] ?? "";
            const cents = text.trim() === "" ? null : parseMoneyToCents(text);
            const expectedCents = current.data?.expectedByMethod?.[method] ?? 0;
            return (
              <div key={method} className="flex flex-col gap-2">
                <label htmlFor={`caja-${method}`} className="text-label-lg text-on-surface">
                  {methodLabel(method)} (opcional)
                </label>
                <input
                  id={`caja-${method}`}
                  inputMode="decimal"
                  value={text}
                  onChange={(e) => setReceived((before) => ({ ...before, [method]: e.target.value }))}
                  placeholder="0,00"
                  aria-describedby={`caja-${method}-esperado`}
                  className={FIELD}
                />
                <p id={`caja-${method}-esperado`} className="text-body-sm text-on-surface-variant">
                  Esperado {formatMoney(expectedCents)}
                  {cents === null && ". Si lo dejás vacío queda sin verificar."}
                </p>
                {cents !== null && <CountPreview countedCents={cents} expectedCents={expectedCents} />}
              </div>
            );
          })}
          <label className="flex flex-col gap-2 text-label-lg text-on-surface">
            Nota de cierre (opcional)
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={MAX_NOTE}
              rows={2}
              className="w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </label>
          {alert}
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
            Confirmar cierre
          </button>
        </form>
      </Drawer>
    </section>
  );
}
