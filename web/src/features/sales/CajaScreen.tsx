import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { apiJson } from "../../lib/api";
import { Drawer } from "../../components/Drawer";
import { formatDate } from "../../lib/format";
import { formatQuantity } from "../../lib/quantity";
import { lastOfPreviousMonth, firstOfMonth, previousMonthStart, shiftDays, todayArg } from "../../lib/dateRanges";
import { formatMoney } from "../catalog/money";
import { CancelSaleForm } from "./CancelSaleForm";
import { CashPanel } from "./CashPanel";
import { CashStatusPill, DifferenceChip, differenceText } from "./cashUi";

interface Session {
  id: string;
  status: "open" | "closed";
  openedAt: string;
  openingCents: number;
  closedAt: string | null;
  countedCents: number | null;
  expectedCents: number | null;
  differenceCents: number | null;
}

interface SessionPage {
  items: Session[];
  nextCursor: string | null;
}

type StatusFilter = "all" | "open" | "closed";

interface TimelineRow {
  id: string;
  kind: "sale" | "job" | "debt_payment" | "expense" | "adjustment" | "cancellation";
  createdAt: string;
  description: string | null;
  method: string;
  amountCents: number;
  user: string | null;
  source: { type: "sale" | "job" | "customer"; id: string } | null;
}

interface SaleSummary {
  id: string;
  paymentMethod: string;
  totalCents: number;
  createdAt: string;
  status?: "confirmed" | "cancelled";
  lines?: { name: string; quantity: number; totalCents: number }[];
}

interface Detail {
  session: Session;
  timeline?: TimelineRow[];
  totalsByMethod?: Record<string, number>;
  salesByMethod: Record<string, number>;
  sales: SaleSummary[];
  expenses: { id: string; amountCents: number; createdAt: string }[];
  customerPayments: { id: string; amountCents: number; method: string; createdAt: string }[];
  adjustments: { id: string; direction: "in" | "out"; amountCents: number; reason: string; createdAt: string }[];
}

const METHODS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
  account: "A cuenta",
  card: "Tarjeta",
  mixed: "Pago dividido",
};
const methodLabel = (m: string) => METHODS[m] ?? m;

const KINDS: Record<TimelineRow["kind"], string> = {
  sale: "Venta",
  job: "Trabajo",
  debt_payment: "Cobro de deuda",
  expense: "Compra de insumos",
  adjustment: "Ajuste",
  cancellation: "Anulación",
};

const date = (iso: string) => formatDate(iso.slice(0, 10));
const time = (iso: string) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

const CARD = "flex flex-col gap-4 rounded-2xl bg-surface-container-lowest p-5 shadow-card";
const ERR = "text-body-sm text-error";
const LIST = "flex flex-col divide-y divide-outline-variant/30";
const ROW = "flex items-center justify-between gap-3 py-2.5 text-body-md text-on-surface";

const FILTER_CHIP = "min-h-11 rounded-full px-4 text-label-lg font-semibold transition-colors";
const DATE_INPUT =
  "h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const STATUS_LABELS: Record<StatusFilter, string> = { all: "Todas", open: "Abiertas", closed: "Cerradas" };

interface DatePreset {
  label: string;
  range: () => { from: string; to: string };
}

const DATE_PRESETS: DatePreset[] = [
  { label: "Hoy", range: () => ({ from: todayArg(), to: todayArg() }) },
  { label: "Ayer", range: () => ({ from: shiftDays(todayArg(), -1), to: shiftDays(todayArg(), -1) }) },
  { label: "Este mes", range: () => ({ from: firstOfMonth(todayArg()), to: todayArg() }) },
  { label: "Mes pasado", range: () => ({ from: previousMonthStart(todayArg()), to: lastOfPreviousMonth(todayArg()) }) },
  { label: "Últimos 90 días", range: () => ({ from: shiftDays(todayArg(), -90), to: todayArg() }) },
];

// Query string for one page. Empty filters are left out, so the bare endpoint is requested by default.
function sessionsUrl(status: StatusFilter, from: string, to: string, cursor?: string): string {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return `/api/cash/sessions${qs ? `?${qs}` : ""}`;
}

export function CajaScreen() {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [presetLabel, setPresetLabel] = useState<string | null>(null);

  const sessions = useInfiniteQuery({
    queryKey: ["cashSessions", status, from, to],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiJson<SessionPage>(sessionsUrl(status, from, to, pageParam)),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = sessions.data?.pages.flatMap((page) => page.items) ?? [];
  const filtersActive = status !== "all" || from !== "" || to !== "";

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-32">
      <CashPanel />
      <section aria-label="Sesiones de caja" className={CARD}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-headline-sm font-semibold text-on-surface">Sesiones</h2>
          {filtersActive && (
            <button
              type="button"
              onClick={() => {
                setStatus("all");
                setFrom("");
                setTo("");
                setPresetLabel(null);
              }}
              className="min-h-11 rounded-full px-3 text-label-lg font-medium text-primary hover:bg-surface-container"
            >
              Limpiar
            </button>
          )}
        </div>

        <div role="group" aria-label="Estado" className="flex flex-wrap gap-2">
          {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((value) => {
            const selected = status === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => setStatus(value)}
                className={`${FILTER_CHIP} ${
                  selected ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                }`}
              >
                {STATUS_LABELS[value]}
              </button>
            );
          })}
        </div>

        <div role="group" aria-label="Rangos rápidos" className="flex flex-wrap gap-2">
          {DATE_PRESETS.map((preset) => {
            const selected = presetLabel === preset.label;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  const range = preset.range();
                  setFrom(range.from);
                  setTo(range.to);
                  setPresetLabel(preset.label);
                }}
                className={`${FILTER_CHIP} ${
                  selected ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <p className="text-label-md text-on-surface-variant">Rango personalizado</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
            Desde
            <input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPresetLabel(null); }} className={DATE_INPUT} />
          </label>
          <label className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
            Hasta
            <input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPresetLabel(null); }} className={DATE_INPUT} />
          </label>
        </div>

        {sessions.isPending && <p className="text-body-sm text-on-surface-variant">Cargando sesiones...</p>}
        {sessions.isError && (
          <p role="alert" className={ERR}>
            No se pudieron cargar las sesiones.
          </p>
        )}
        {sessions.isSuccess && items.length === 0 && (
          <p className="text-body-md text-on-surface-variant">
            {filtersActive ? "Ninguna sesión coincide con el filtro." : "Todavía no hay sesiones de caja."}
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {items.map((s) => (
            <li key={s.id}>
              <Link
                to={`/caja/${s.id}`}
                className="flex flex-col gap-3 rounded-xl bg-surface-container p-4 transition-transform duration-150 active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-body-lg font-semibold text-on-surface">{date(s.openedAt)}</span>
                  <CashStatusPill open={s.status === "open"} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-body-md text-on-surface-variant">
                  <span>Inicial {formatMoney(s.openingCents)}</span>
                  {s.status === "closed" && <DifferenceChip cents={s.differenceCents ?? 0} />}
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {sessions.hasNextPage && (
          <button
            type="button"
            disabled={sessions.isFetchingNextPage}
            onClick={() => sessions.fetchNextPage()}
            className="min-h-12 w-full rounded-2xl bg-surface-container px-4 text-label-lg font-semibold text-on-surface transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
          >
            {sessions.isFetchingNextPage ? "Cargando..." : "Ver más sesiones"}
          </button>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "error" }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-label-md text-on-surface-variant">{label}</span>
      <span className={`text-headline-sm font-semibold tabular-nums ${tone === "error" ? "text-error" : "text-on-surface"}`}>
        {value}
      </span>
    </div>
  );
}

function signedMoney(cents: number) {
  return `${cents < 0 ? "−" : "+"} ${formatMoney(Math.abs(cents))}`;
}

function CancelledTag() {
  return <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-label-md font-medium text-error">Anulada</span>;
}

// What the row shows, the same whether or not it opens something.
function MovementBody({ row, cancelled }: { row: TimelineRow; cancelled: boolean }) {
  return (
    <>
      <span className="flex min-w-0 flex-col text-left">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-on-surface">
          {KINDS[row.kind]}
          {cancelled && <CancelledTag />}
        </span>
        {row.description && <span className="break-words text-body-sm text-on-surface">{row.description}</span>}
        <span className="break-words text-body-sm text-on-surface-variant">
          {time(row.createdAt)} · {methodLabel(row.method)} · {row.user ?? "Sin usuario"}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <span className={`font-semibold tabular-nums ${row.amountCents < 0 ? "text-error" : ""}`}>{signedMoney(row.amountCents)}</span>
        {row.source && (
          <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">chevron_right</span>
        )}
      </span>
    </>
  );
}

const MOVEMENT = "flex min-h-11 w-full items-center justify-between gap-3 py-2.5 text-body-md text-on-surface";
const MOVEMENT_ACTION = `${MOVEMENT} rounded-xl transition-colors hover:bg-surface-container`;

function Movements({
  rows,
  totals,
  sales,
  sessionOpen,
}: {
  rows: TimelineRow[];
  totals: Record<string, number>;
  sales: SaleSummary[];
  sessionOpen: boolean;
}) {
  const [selected, setSelected] = useState<{ saleId: string; isJob: boolean; jobText?: string | null } | null>(null);
  const closeSale = useCallback(() => setSelected(null), []);
  const sale = sales.find((x) => x.id === selected?.saleId);
  const isJob = selected?.isJob ?? false;

  return (
    <section aria-label="Movimientos" className={CARD}>
      <h3 className="text-label-lg text-on-surface">Movimientos</h3>
      {rows.length === 0 && <p className="text-body-md text-on-surface-variant">Sin movimientos.</p>}
      <ul aria-label="Lista de movimientos" className={LIST}>
        {rows.map((row) => {
          const { source } = row;
          // The id of a charge row is "<sale id>:<method>"; the source of a job row is the job, not its sale.
          const charge = row.kind === "sale" || row.kind === "job" ? sales.find((x) => row.id.startsWith(`${x.id}:`)) : undefined;
          const body = <MovementBody row={row} cancelled={charge?.status === "cancelled"} />;
          return (
            <li key={row.id}>
              {source === null ? (
                <div className={MOVEMENT}>
                  {body}
                </div>
              ) : source.type === "sale" ? (
                <button type="button" aria-haspopup="dialog" onClick={() => setSelected({ saleId: source.id, isJob: false })} className={MOVEMENT_ACTION}>
                  {body}
                </button>
              ) : (
                <Link to={source.type === "job" ? `/jobs/${source.id}` : `/customers/${source.id}`} className={MOVEMENT_ACTION}>
                  {body}
                </Link>
              )}
              {row.kind === "job" && charge && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setSelected({ saleId: charge.id, isJob: true, jobText: row.description })}
                  className="-ml-3 min-h-11 rounded-full px-3 text-label-lg font-medium text-primary hover:bg-surface-container"
                >
                  Ver cobro
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > 0 && (
        <ul aria-label="Totales por medio de pago" className="flex flex-col gap-2 rounded-xl bg-surface-container p-4">
          {Object.entries(totals).map(([method, cents]) => {
            const count = rows.filter((row) => row.method === method).length;
            return (
              <li key={method} className="flex items-center justify-between gap-3 text-body-md text-on-surface">
                <span className="min-w-0">
                  <span className="block">{method === "account" ? "A cuenta (sin cobrar)" : methodLabel(method)}</span>
                  <span className="block text-body-sm text-on-surface-variant">{count === 1 ? "1 operación" : `${count} operaciones`}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{signedMoney(cents)}</span>
              </li>
            );
          })}
        </ul>
      )}

      <Drawer open={sale !== undefined} title={isJob ? "Detalle del cobro" : "Detalle de la venta"} onClose={closeSale}>
        {sale && (
          <div className="flex flex-col gap-3">
            <p className="text-body-sm text-on-surface-variant">
              {date(sale.createdAt)} {time(sale.createdAt)} · {methodLabel(sale.paymentMethod)}
            </p>
            {/* A job charge is stored without lines: its services are named in the movement. */}
            <ul aria-label={isJob ? "Servicio cobrado" : "Ítems de la venta"} className={LIST}>
              {isJob && <li className={`${ROW} break-words`}>{selected?.jobText ?? "Servicio sin nombre"}</li>}
              {(sale.lines ?? []).map((line, index) => (
                <li key={index} className={ROW}>
                  <span className="min-w-0 break-words">
                    {formatQuantity(line.quantity)} × {line.name}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatMoney(line.totalCents)}</span>
                </li>
              ))}
            </ul>
            <p className="flex items-center justify-between gap-3 text-body-lg font-semibold text-on-surface">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(sale.totalCents)}</span>
            </p>
            {sale.status === "cancelled" ? (
              <p role="status" className="text-body-md font-semibold text-error">
                {isJob ? "Cobro anulado" : "Venta anulada"}
              </p>
            ) : (
              sessionOpen && <CancelSaleForm key={sale.id} saleId={sale.id} isJob={isJob} />
            )}
          </div>
        )}
      </Drawer>
    </section>
  );
}

export function CajaDetail() {
  const { id = "" } = useParams();
  const detail = useQuery({
    queryKey: ["cashSession", id],
    queryFn: () => apiJson<Detail>(`/api/cash/sessions/${id}`),
  });
  const d = detail.data;
  const s = d?.session;
  const salesTotal = d ? Object.values(d.salesByMethod).reduce((sum, cents) => sum + cents, 0) : 0;

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-32">
      <Link to="/caja" className="flex min-h-11 w-fit items-center gap-2 rounded-xl px-2 text-on-surface hover:bg-surface-container">
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
        <span className="text-headline-sm font-bold tracking-tight">Caja</span>
      </Link>

      {detail.isPending && <p className="text-body-sm text-on-surface-variant">Cargando sesión...</p>}
      {detail.isError && (
        <p role="alert" className={ERR}>
          No se pudo cargar la sesión.
        </p>
      )}

      {d && s && (
        <>
          <section aria-label="Resumen de la sesión" className={CARD}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-headline-sm font-semibold text-on-surface">{date(s.openedAt)}</h2>
              <CashStatusPill open={s.status === "open"} />
            </div>
            <p className="text-body-sm text-on-surface-variant">
              Apertura {time(s.openedAt)}
              {s.closedAt && ` · Cierre ${time(s.closedAt)}`}
            </p>
            {s.status === "closed" ? (
              <div className="grid grid-cols-3 gap-3 rounded-xl bg-surface-container p-4">
                <Stat label="Contado" value={formatMoney(s.countedCents ?? 0)} />
                <Stat label="Esperado" value={formatMoney(s.expectedCents ?? 0)} />
                <div className="flex flex-col gap-1">
                  <span className="text-label-md text-on-surface-variant">Diferencia</span>
                  <span
                    className={`text-headline-sm font-semibold tabular-nums ${
                      (s.differenceCents ?? 0) === 0 ? "text-on-surface" : "text-error"
                    }`}
                  >
                    {formatMoney(s.differenceCents ?? 0)}
                  </span>
                </div>
                <p className="col-span-3 text-body-sm text-on-surface">{differenceText(s.differenceCents ?? 0)}</p>
              </div>
            ) : (
              <div className="rounded-xl bg-surface-container p-4">
                <Stat label="Inicial" value={formatMoney(s.openingCents)} />
              </div>
            )}
          </section>

          {d.timeline && <Movements rows={d.timeline} totals={d.totalsByMethod ?? {}} sales={d.sales} sessionOpen={s.status === "open"} />}

          <section aria-label="Ventas por forma de pago" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Ventas por forma de pago</h3>
            {Object.keys(d.salesByMethod).length === 0 ? (
              <p className="text-body-md text-on-surface-variant">Sin ventas.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {Object.entries(d.salesByMethod).map(([m, cents]) => {
                  const share = salesTotal > 0 ? Math.round((cents / salesTotal) * 100) : 0;
                  return (
                    <li key={m} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-3 text-body-md text-on-surface">
                        <span>{methodLabel(m)}</span>
                        <span className="font-semibold tabular-nums">{formatMoney(cents)}</span>
                      </div>
                      <div
                        role="presentation"
                        className="h-2 w-full overflow-hidden rounded-full bg-surface-container-high"
                      >
                        <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-label="Ventas" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Ventas</h3>
            {d.sales.length === 0 && <p className="text-body-md text-on-surface-variant">Sin ventas.</p>}
            <ul aria-label="Lista de ventas" className={LIST}>
              {d.sales.map((x) => (
                <li key={x.id} className={ROW}>
                  <span className="flex flex-wrap items-center gap-2 text-on-surface-variant">
                    {time(x.createdAt)} · {methodLabel(x.paymentMethod)}
                    {x.status === "cancelled" && <CancelledTag />}
                  </span>
                  <span className="font-semibold tabular-nums">{formatMoney(x.totalCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Egresos" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Egresos</h3>
            {d.expenses.length === 0 && <p className="text-body-md text-on-surface-variant">Sin egresos.</p>}
            <ul aria-label="Lista de egresos" className={LIST}>
              {d.expenses.map((x) => (
                <li key={x.id} className={ROW}>
                  <span className="text-on-surface-variant">{time(x.createdAt)}</span>
                  <span className="font-semibold tabular-nums text-error">{formatMoney(x.amountCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Ajustes" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Ajustes</h3>
            {d.adjustments.length === 0 && <p className="text-body-md text-on-surface-variant">Sin ajustes.</p>}
            <ul aria-label="Lista de ajustes" className={LIST}>
              {d.adjustments.map((x) => (
                <li key={x.id} className={ROW}>
                  <span className="flex flex-col">
                    <span className="text-on-surface">{x.reason}</span>
                    <span className="text-body-sm text-on-surface-variant">
                      {time(x.createdAt)} · {x.direction === "in" ? "Ingreso" : "Egreso"}
                    </span>
                  </span>
                  <span className={`font-semibold tabular-nums ${x.direction === "out" ? "text-error" : ""}`}>
                    {x.direction === "out" ? "−" : "+"} {formatMoney(x.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Cobros de deuda" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Cobros de deuda</h3>
            {d.customerPayments.length === 0 && <p className="text-body-md text-on-surface-variant">Sin cobros.</p>}
            <ul aria-label="Lista de cobros" className={LIST}>
              {d.customerPayments.map((x) => (
                <li key={x.id} className={ROW}>
                  <span className="text-on-surface-variant">
                    {time(x.createdAt)} · {methodLabel(x.method)}
                  </span>
                  <span className="font-semibold tabular-nums">{formatMoney(x.amountCents)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
