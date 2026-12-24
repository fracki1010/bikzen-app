import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BackLink } from "../../components/BackHeader";
import { ChipFilter } from "../../components/ChipFilter";
import { Drawer } from "../../components/Drawer";
import { apiJson } from "../../lib/api";
import { firstOfMonth, shiftDays, todayArg } from "../../lib/dateRanges";
import { formatQuantity } from "../../lib/quantity";
import { formatMoney } from "../catalog/money";
import { CancelledTag, CARD, date, ERR, LIST, MAIN, methodLabel, PAGE_GRID, PAGE_TITLE, ROW, SIDE, time } from "./cashUi";
import { PeriodFilter } from "./PeriodFilter";

interface Sale {
  id: string;
  createdAt: string;
  status: "confirmed" | "cancelled";
  totalCents: number;
  payments: { method: string; amountCents: number }[];
  isJob: boolean;
  lines: { name: string; quantity: number; unitPriceCents: number; totalCents: number }[];
}

// What the counter offers today. Any other method stored in the period is added to the filter.
const COUNTER_METHODS = ["cash", "transfer", "mercadopago", "check", "other", "account"];
const PAGE = 50;
const MAX_PERIOD_DAYS = 366;

// What a sale adds under the chosen method: a split sale adds only the part paid that way.
const centsFor = (sale: Sale, method: string) =>
  method === "all"
    ? sale.totalCents
    : sale.payments.reduce((sum, part) => (part.method === method ? sum + part.amountCents : sum), 0);

const methodsText = (sale: Sale) => sale.payments.map((part) => methodLabel(part.method)).join(" + ");

function periodProblem(from: string, to: string): string | null {
  if (!from || !to) return "Elige las dos fechas.";
  if (from > to) return "La fecha Desde no puede ser posterior a Hasta.";
  if (shiftDays(from, MAX_PERIOD_DAYS) <= to) return "Elige un período de hasta un año.";
  return null;
}

export function SalesScreen() {
  const [period, setPeriod] = useState(() => ({ from: firstOfMonth(todayArg()), to: todayArg() }));
  const [method, setMethod] = useState("all");
  const [visible, setVisible] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const closeSale = useCallback(() => setSelectedId(null), []);

  const { from, to } = period;
  const problem = periodProblem(from, to);
  const query = useQuery({
    queryKey: ["sales", from, to],
    queryFn: () => apiJson<{ sales: Sale[] }>(`/api/sales?from=${from}&to=${to}`),
    enabled: problem === null,
  });
  const all = query.data?.sales ?? [];
  const methods = [...new Set([...COUNTER_METHODS, ...all.flatMap((sale) => sale.payments.map((part) => part.method)), method])].filter(
    (value) => value !== "all",
  );
  const sales = method === "all" ? all : all.filter((sale) => sale.payments.some((part) => part.method === method));
  const sold = sales.filter((sale) => sale.status !== "cancelled");
  const cancelledCount = sales.length - sold.length;
  const soldCents = sold.reduce((sum, sale) => sum + centsFor(sale, method), 0);
  const selected = all.find((sale) => sale.id === selectedId);

  return (
    <div className={PAGE_GRID}>
      <BackLink to="/caja" label="Caja" />

      <section aria-label="Filtros de ventas" className={`${CARD} lg:contents`}>
        <h2 className={PAGE_TITLE}>Ventas</h2>
        <div className={`${SIDE} gap-4 lg:[&_[role=group]]:flex-wrap`}>
          <PeriodFilter
            from={from}
            to={to}
            initialPreset="Este mes"
            quick={["Hoy", "Este mes"]}
            onChange={(range) => {
              setPeriod(range);
              setVisible(PAGE);
            }}
          />
          <p className="text-label-md text-on-surface-variant">Medio de pago</p>
          <ChipFilter
            label="Medio de pago"
            options={[{ value: "all", label: "Todos" }, ...methods.map((value) => ({ value, label: methodLabel(value) }))]}
            value={method}
            onChange={(value) => {
              setMethod(value);
              setVisible(PAGE);
            }}
          />
          {problem && (
            <p role="alert" className={ERR}>
              {problem}
            </p>
          )}
        </div>
      </section>

      {!problem && (
        <section aria-label="Resultado" className={`${CARD} ${MAIN}`}>
          {query.isPending && <p className="text-body-sm text-on-surface-variant">Cargando ventas...</p>}
          {query.isError && (
            <p role="alert" className={ERR}>
              No se pudieron cargar las ventas.
            </p>
          )}
          {query.isSuccess && sales.length === 0 && (
            <p className="text-body-md text-on-surface-variant">
              {all.length === 0 ? "No hay ventas en este período." : "No hay ventas con ese medio de pago en este período."}
            </p>
          )}
          {query.isSuccess && sales.length > 0 && (
            <>
              <div role="status" className="flex flex-col gap-1">
                <span className="text-label-md text-on-surface-variant">Total vendido</span>
                <span className="text-headline-sm font-semibold tabular-nums text-on-surface">{formatMoney(soldCents)}</span>
                <span className="text-body-sm text-on-surface-variant">
                  {sold.length === 1 ? "1 venta" : `${sold.length} ventas`}
                  {cancelledCount > 0 && ` · ${cancelledCount === 1 ? "1 anulada, no suma" : `${cancelledCount} anuladas, no suman`}`}
                </span>
              </div>
              <ul aria-label="Ventas" className={LIST}>
                {sales.slice(0, visible).map((sale) => (
                  <li key={sale.id}>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setSelectedId(sale.id)}
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl py-2.5 text-left text-body-md text-on-surface transition-colors hover:bg-surface-container lg:-mx-3 lg:w-[calc(100%+1.5rem)] lg:px-3 xl:grid xl:grid-cols-[14.5rem_minmax(0,1fr)_10rem]"
                    >
                      <SaleRow sale={sale} cents={centsFor(sale, method)} />
                    </button>
                  </li>
                ))}
              </ul>
              {sales.length > visible && (
                <button
                  type="button"
                  onClick={() => setVisible((count) => count + PAGE)}
                  className="min-h-12 w-full rounded-2xl bg-surface-container px-4 text-label-lg font-semibold text-on-surface transition-transform duration-150 active:scale-[0.98] lg:w-auto lg:self-start lg:px-8"
                >
                  Ver más ventas
                </button>
              )}
            </>
          )}
        </section>
      )}

      <Drawer open={selected !== undefined} title={selected?.isJob ? "Detalle del trabajo cobrado" : "Detalle de la venta"} onClose={closeSale}>
        {selected && <SaleDetail sale={selected} />}
      </Drawer>
    </div>
  );
}

function SaleRow({ sale, cents }: { sale: Sale; cents: number }) {
  const cancelled = sale.status === "cancelled";
  return (
    <>
      <span className="flex min-w-0 flex-col xl:contents">
        <span className="flex flex-wrap items-center gap-2 font-semibold xl:tabular-nums">
          {date(sale.createdAt)} · {time(sale.createdAt)}
          {cancelled && <CancelledTag />}
        </span>
        <span className="break-words text-body-sm text-on-surface-variant">
          {sale.isJob && "Trabajo · "}
          {methodsText(sale)}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 xl:justify-end">
        <span className="flex flex-col text-right tabular-nums">
          <span className={cancelled ? "text-on-surface-variant line-through" : "font-semibold"}>{formatMoney(cents)}</span>
          {cents !== sale.totalCents && (
            <span className="text-body-sm text-on-surface-variant">de {formatMoney(sale.totalCents)}</span>
          )}
        </span>
        <span className="material-symbols-outlined text-[20px] text-on-surface-variant" aria-hidden="true">chevron_right</span>
      </span>
    </>
  );
}

function SaleDetail({ sale }: { sale: Sale }) {
  const linesCents = sale.lines.reduce((sum, line) => sum + line.totalCents, 0);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-sm text-on-surface-variant">
        {date(sale.createdAt)} {time(sale.createdAt)}
      </p>
      {sale.lines.length > 0 && (
        <ul aria-label="Productos y servicios" className={LIST}>
          {sale.lines.map((line, index) => (
            <li key={index} className={ROW}>
              <span className="flex min-w-0 flex-col">
                <span className="break-words">{line.name}</span>
                <span className="text-body-sm tabular-nums text-on-surface-variant">
                  {formatQuantity(line.quantity)} × {formatMoney(line.unitPriceCents)}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatMoney(line.totalCents)}</span>
            </li>
          ))}
        </ul>
      )}
      {/* A job can be edited after it was charged; the sale keeps what was really charged. */}
      {linesCents !== sale.totalCents && (
        <p className="text-body-sm text-on-surface-variant">
          {sale.isJob ? "El trabajo cambió después de cobrarse. El total es lo que se cobró." : "El detalle no coincide con el total cobrado."}
        </p>
      )}
      <p className="flex items-center justify-between gap-3 text-body-lg font-semibold text-on-surface">
        <span>Total</span>
        <span className="tabular-nums">{formatMoney(sale.totalCents)}</span>
      </p>
      <ul aria-label="Medios de pago de la venta" className={LIST}>
        {sale.payments.map((part, index) => (
          <li key={index} className={ROW}>
            <span className="text-on-surface-variant">{methodLabel(part.method)}</span>
            <span className="tabular-nums">{formatMoney(part.amountCents)}</span>
          </li>
        ))}
      </ul>
      {sale.status === "cancelled" && (
        <p role="status" className="text-body-md font-semibold text-error">
          {sale.isJob ? "Cobro anulado" : "Venta anulada"}
        </p>
      )}
    </div>
  );
}
