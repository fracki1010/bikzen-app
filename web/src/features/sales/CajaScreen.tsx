import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { apiJson } from "../../lib/api";
import { BackLink } from "../../components/BackHeader";
import { ChipFilter } from "../../components/ChipFilter";
import { Drawer } from "../../components/Drawer";
import { dayArg, todayArg } from "../../lib/dateRanges";
import { formatQuantity } from "../../lib/quantity";
import { formatMoney } from "../catalog/money";
import { CancelSaleForm } from "./CancelSaleForm";
import { CashPanel } from "./CashPanel";
import {
  CancelledTag,
  CARD,
  CashStatusPill,
  date,
  DifferenceChip,
  differenceText,
  ERR,
  LIST,
  MAIN,
  type MethodCount,
  methodLabel,
  PAGE_GRID,
  PAGE_TITLE,
  ROW,
  SIDE,
  time,
} from "./cashUi";
import { PeriodFilter } from "./PeriodFilter";

interface Session {
  id: string;
  status: "open" | "closed";
  openedAt: string;
  openingCents: number;
  closedAt: string | null;
  countedCents: number | null;
  expectedCents: number | null;
  differenceCents: number | null;
  openedBy?: string | null;
  closedBy?: string | null;
  closingNote?: string | null;
  methodCounts?: MethodCount[] | null;
}

interface SessionPage {
  items: Session[];
  nextCursor: string | null;
}

interface TimelineRow {
  id: string;
  kind: "sale" | "job" | "debt_payment" | "expense" | "adjustment" | "cancellation";
  createdAt: string;
  description: string | null;
  method: string;
  amountCents: number;
  user: string | null;
  origin?: "counter" | "debts" | "stock" | "cash" | null;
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

const ORIGINS = { counter: "Puesto", debts: "Deudas", stock: "Stock", cash: "Caja" };
const originText = (origin: TimelineRow["origin"]) => (origin ? `Desde ${ORIGINS[origin]}` : "Origen sin registrar");

const KINDS: Record<TimelineRow["kind"], string> = {
  sale: "Venta",
  job: "Trabajo",
  debt_payment: "Cobro de deuda",
  expense: "Compra de insumos",
  adjustment: "Ajuste",
  cancellation: "Anulación",
};

const ALL = "Todas";

// Query string for one page. Empty filters are left out, so the bare endpoint is requested by default.
function sessionsUrl(from: string, to: string, cursor?: string): string {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return `/api/cash/sessions${qs ? `?${qs}` : ""}`;
}

const ENTRIES = [
  { to: "/caja/ventas", label: "Ver ventas" },
  { to: "/caja/movimientos", label: "Movimientos" },
  { to: "/caja/cajas", label: "Cajas" },
];

// Only what the open cash needs now; every list has its own screen.
export function CajaScreen() {
  return (
    <div className={`${PAGE_GRID} lg:pt-0`}>
      <CashPanel />
      <ul aria-label="Consultas de caja" className="flex flex-col gap-3 lg:col-start-2 lg:row-start-4">
        {ENTRIES.map(({ to, label }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-surface-container-lowest px-5 text-body-lg font-semibold text-on-surface shadow-card transition duration-150 active:scale-[0.98] lg:min-h-12 lg:text-label-lg lg:hover:bg-surface-container-low"
            >
              {label}
              <span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">chevron_right</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Every cash session there was, newest first, with one filter by period.
export function SessionsScreen() {
  const [{ from, to }, setPeriod] = useState({ from: "", to: "" });

  const sessions = useInfiniteQuery({
    queryKey: ["cashSessions", from, to],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiJson<SessionPage>(sessionsUrl(from, to, pageParam)),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = sessions.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className={PAGE_GRID}>
      <BackLink to="/caja" label="Caja" />
      <section aria-label="Sesiones de caja" className={`${CARD} lg:contents`}>
        <h2 className={PAGE_TITLE}>Cajas</h2>
        <div className={`${SIDE} gap-4`}>
          <PeriodFilter from={from} to={to} initialPreset={ALL} allLabel={ALL} onChange={setPeriod} />
        </div>

        <div className={`${MAIN} gap-4`}>
          {sessions.isPending && <p className="text-body-sm text-on-surface-variant">Cargando sesiones...</p>}
          {sessions.isError && (
            <p role="alert" className={ERR}>
              No se pudieron cargar las sesiones.
            </p>
          )}
          {sessions.isSuccess && items.length === 0 && (
            <p className="text-body-md text-on-surface-variant">
              {from || to ? "Ninguna sesión coincide con el filtro." : "Todavía no hay sesiones de caja."}
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {items.map((s) => (
              <li key={s.id}>
                <Link
                  to={`/caja/${s.id}`}
                  className="flex flex-col gap-3 rounded-xl bg-surface-container p-4 transition duration-150 active:scale-[0.98] lg:hover:bg-surface-container-high xl:grid xl:grid-cols-[15rem_minmax(0,1fr)] xl:items-center xl:gap-8"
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
              className="min-h-12 w-full rounded-2xl bg-surface-container px-4 text-label-lg font-semibold text-on-surface transition-transform duration-150 active:scale-[0.98] disabled:opacity-50 lg:w-auto lg:self-start lg:px-8"
            >
              {sessions.isFetchingNextPage ? "Cargando..." : "Ver más sesiones"}
            </button>
          )}
        </div>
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

// What the row shows, the same whether or not it opens something.
function MovementBody({ row, cancelled }: { row: TimelineRow; cancelled: boolean }) {
  return (
    <>
      <span className="flex min-w-0 flex-col text-left xl:contents">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-on-surface xl:col-start-2 xl:row-start-1">
          {KINDS[row.kind]}
          {cancelled && <CancelledTag />}
        </span>
        {row.description && (
          <span className="break-words text-body-sm text-on-surface xl:col-start-2 xl:row-start-2">{row.description}</span>
        )}
        <span className="break-words text-body-sm text-on-surface-variant xl:contents">
          <span className="xl:col-start-1 xl:row-start-1 xl:whitespace-nowrap xl:tabular-nums">{time(row.createdAt)}</span>
          <span className="xl:sr-only"> · </span>
          <span className="xl:col-start-3 xl:row-start-1 xl:text-on-surface">{methodLabel(row.method)}</span>
          <span className="xl:sr-only"> · </span>
          <span className="xl:col-start-3 xl:row-start-2">
            {originText(row.origin)} · {row.user ?? "Sin usuario"}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 xl:col-start-4 xl:row-span-2 xl:row-start-1 xl:justify-end xl:self-center">
        <span className={`font-semibold tabular-nums ${row.amountCents < 0 ? "text-error" : ""} ${row.source ? "" : "xl:pr-7"}`}>
          {signedMoney(row.amountCents)}
        </span>
        {row.source && (
          <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">chevron_right</span>
        )}
      </span>
    </>
  );
}

// From xl the same row lines up as a table: time, what it was, how and who, amount.
const MOVEMENT =
  "relative flex min-h-11 w-full items-center justify-between gap-3 py-2.5 text-body-md text-on-surface lg:-mx-3 lg:w-[calc(100%+1.5rem)] lg:px-3 xl:grid xl:grid-cols-[4.25rem_minmax(0,1fr)_11rem_9.5rem] xl:content-center xl:items-baseline xl:gap-y-0";
const MOVEMENT_ACTION = `${MOVEMENT} rounded-xl transition-colors hover:bg-surface-container`;

function Movements({
  rows: allRows,
  totals: allTotals,
  sales,
  sessionOpen,
  byDay = false,
}: {
  rows: TimelineRow[];
  totals: Record<string, number>;
  sales: SaleSummary[];
  sessionOpen: boolean;
  // Newest first, under one heading per day, with the "Hoy" filter and the totals above.
  byDay?: boolean;
}) {
  const [onlyToday, setOnlyToday] = useState(false);
  const today = todayArg();
  const rows = onlyToday ? allRows.filter((row) => dayArg(row.createdAt) === today) : allRows;
  const totals = onlyToday
    ? rows.reduce<Record<string, number>>((sum, row) => ({ ...sum, [row.method]: (sum[row.method] ?? 0) + row.amountCents }), {})
    : allTotals;
  const [selected, setSelected] = useState<{ saleId: string; isJob: boolean; jobText?: string | null } | null>(null);
  const closeSale = useCallback(() => setSelected(null), []);
  const sale = sales.find((x) => x.id === selected?.saleId);
  const isJob = selected?.isJob ?? false;

  const days: [string, TimelineRow[]][] = [];
  if (byDay) {
    for (const row of [...rows].reverse()) {
      const day = date(row.createdAt);
      const last = days.at(-1);
      if (last?.[0] === day) last[1].push(row);
      else days.push([day, [row]]);
    }
  }

  const renderRow = (row: TimelineRow) => {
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
            className="-ml-3 min-h-11 rounded-full px-3 text-label-lg xl:ml-17 font-medium text-primary hover:bg-surface-container"
          >
            Ver cobro
          </button>
        )}
      </li>
    );
  };

  const totalsList = rows.length > 0 && (
    <ul
      aria-label="Totales por medio de pago"
      className={`flex flex-col gap-2 rounded-xl bg-surface-container p-4 ${byDay ? "lg:gap-3 lg:rounded-2xl lg:bg-surface-container-lowest lg:p-5 lg:shadow-card" : "lg:max-w-md"}`}
    >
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
  );

  return (
    <section aria-label="Movimientos" className={byDay ? `${CARD} lg:contents` : `${CARD} lg:order-1 lg:col-span-2`}>
      {byDay ? (
        <h2 className={PAGE_TITLE}>Movimientos</h2>
      ) : (
        <h3 className="text-label-lg text-on-surface">Movimientos</h3>
      )}
      {byDay && (
        <div className="flex flex-col gap-4 empty:hidden lg:col-start-2 lg:row-start-3">
          {allRows.length > 0 && (
            <ChipFilter
              label="Mostrar"
              options={[{ value: "all", label: "Toda la caja" }, { value: "today", label: "Hoy" }]}
              value={onlyToday ? "today" : "all"}
              onChange={(value) => setOnlyToday(value === "today")}
            />
          )}
          {totalsList}
        </div>
      )}
      <div className={byDay ? `${MAIN} gap-4` : "contents"}>
        {rows.length === 0 && <p className="text-body-md text-on-surface-variant">{onlyToday ? "Sin movimientos hoy." : "Sin movimientos."}</p>}
        {byDay ? (
          days.map(([day, dayRows]) => (
            <div key={day} className="flex flex-col gap-1">
              <h3 className="text-label-lg font-semibold text-on-surface-variant">{day}</h3>
              <ul aria-label={`Movimientos del ${day}`} className={LIST}>
                {dayRows.map(renderRow)}
              </ul>
            </div>
          ))
        ) : (
          <ul aria-label="Lista de movimientos" className={LIST}>
            {rows.map(renderRow)}
          </ul>
        )}
      </div>
      {!byDay && totalsList}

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

// Every movement of the open cash session, by day and newest first.
export function MovementsScreen() {
  const current = useQuery({
    queryKey: ["cashCurrent"],
    queryFn: () => apiJson<{ session: { id: string } } | null>("/api/cash/current"),
  });
  const id = current.data?.session.id;
  const detail = useQuery({
    queryKey: ["cashSession", id],
    queryFn: () => apiJson<Detail>(`/api/cash/sessions/${id}`),
    enabled: id !== undefined,
  });
  const d = id === undefined ? undefined : detail.data;

  return (
    <div className={PAGE_GRID}>
      <BackLink to="/caja" label="Caja" />
      {current.data === null ? (
        <section aria-label="Movimientos" className={`${CARD} lg:col-span-2 lg:max-w-3xl`}>
          <h2 className="text-headline-sm font-semibold text-on-surface">Movimientos</h2>
          <p className="text-body-md text-on-surface-variant">
            La caja está cerrada. Los movimientos de las cajas anteriores están en Cajas.
          </p>
          <Link
            to="/caja/cajas"
            className="flex min-h-12 items-center justify-center rounded-2xl bg-surface-container px-4 text-label-lg font-semibold text-on-surface lg:self-start lg:px-8"
          >
            Ver cajas
          </Link>
        </section>
      ) : d?.timeline ? (
        <Movements rows={d.timeline} totals={d.totalsByMethod ?? {}} sales={d.sales} sessionOpen={d.session.status === "open"} byDay />
      ) : current.isError || detail.isError ? (
        <p role="alert" className={ERR}>
          No se pudieron cargar los movimientos.
        </p>
      ) : (
        <p className="text-body-sm text-on-surface-variant">Cargando movimientos...</p>
      )}
    </div>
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
    <div className="flex flex-col gap-5 px-4 pt-4 pb-32 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:gap-y-4 lg:pb-6">
      <div className="lg:col-span-2">
        <BackLink to="/caja/cajas" label="Cajas" />
      </div>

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
              Apertura {time(s.openedAt)} · {s.openedBy ?? "Sin usuario"}
              {s.closedAt && (
                <span className="block">
                  Cierre {time(s.closedAt)} · {s.closedBy ?? "Sin usuario"}
                </span>
              )}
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
            {s.methodCounts && (
              <ul aria-label="Cierre por medio de pago" className={LIST}>
                {s.methodCounts.map((row) => (
                  <li key={row.method} className={ROW}>
                    <span className="flex min-w-0 flex-col">
                      <span>{methodLabel(row.method)}</span>
                      <span className="text-body-sm tabular-nums text-on-surface-variant">
                        {row.countedCents !== null && `Recibido ${formatMoney(row.countedCents)} · `}
                        Esperado {formatMoney(row.expectedCents)}
                      </span>
                    </span>
                    <span className={`shrink-0 text-right font-semibold ${row.differenceCents ? "text-error" : ""}`}>
                      {row.differenceCents === null ? "Sin verificar" : differenceText(row.differenceCents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {s.closingNote && (
              <div className="flex flex-col gap-1">
                <h3 className="text-label-md text-on-surface-variant">Nota de cierre</h3>
                <p className="whitespace-pre-line break-words text-body-md text-on-surface">{s.closingNote}</p>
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

          <section aria-label="Ventas" className={`${CARD} lg:order-2`}>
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

          <div className="flex flex-col gap-5 lg:order-2 lg:gap-4">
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
          </div>
        </>
      )}
    </div>
  );
}
