import { ARG_TIME_ZONE, dayArg } from "../../lib/dateRanges";
import { formatDate } from "../../lib/format";
import { formatMoney } from "../catalog/money";

// Open/closed state as a pill, shared by the panel, the list and the detail.
export function CashStatusPill({ open }: { open: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label-md font-semibold ${
        open ? "bg-primary-container text-on-primary-container" : "bg-surface-container-high text-on-surface-variant"
      }`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${open ? "bg-primary" : "bg-outline"}`} />
      {open ? "Abierta" : "Cerrada"}
    </span>
  );
}

// The difference in words: what is over or missing compared with the expected cash.
export function differenceText(cents: number): string {
  if (cents === 0) return "Cuadra con lo esperado.";
  return cents > 0 ? `Sobran ${formatMoney(cents)}` : `Faltan ${formatMoney(-cents)}`;
}

// Methods checked at closing besides the cash. countedCents null means nobody checked it.
export const CHECKED_METHODS = ["transfer", "mercadopago", "check", "other"] as const;

export interface MethodCount {
  method: string;
  expectedCents: number;
  countedCents: number | null;
  differenceCents: number | null;
}

// Difference between counted and expected cash. Zero is quiet; any gap is named and colored.
export function DifferenceChip({ cents }: { cents: number }) {
  const tone = cents === 0 ? "bg-surface-container-high text-on-surface-variant" : "bg-error-container text-on-error-container";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-label-md font-semibold tabular-nums ${tone}`}>
      Diferencia {formatMoney(cents)}
    </span>
  );
}

const METHODS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
  check: "Cheque",
  other: "Otro",
  account: "A cuenta",
  card: "Tarjeta",
  mixed: "Pago dividido",
};
export const methodLabel = (m: string) => METHODS[m] ?? m;

// Argentine day of the instant: a sale at 22:00 is stored with the next day in UTC.
export const date = (iso: string) => formatDate(dayArg(iso));
export const time = (iso: string) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: ARG_TIME_ZONE });

export const CARD = "flex flex-col gap-4 rounded-2xl bg-surface-container-lowest p-5 shadow-card";
// Cash screens on desktop: title on top, the main list on the left, totals, filters or actions on the right.
// The section keeps its card on phones; on desktop it dissolves and MAIN and SIDE carry the card.
export const PAGE_GRID =
  "flex flex-col gap-5 px-4 pt-4 pb-32 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_auto_auto_1fr] lg:items-start lg:gap-x-6 lg:gap-y-4 lg:pb-6";
const DESKTOP_CARD = "flex flex-col empty:hidden lg:rounded-2xl lg:bg-surface-container-lowest lg:p-5 lg:shadow-card";
export const MAIN = `${DESKTOP_CARD} lg:col-start-1 lg:row-span-2 lg:row-start-3`;
export const SIDE = `${DESKTOP_CARD} lg:col-start-2 lg:row-start-3`;
export const PAGE_TITLE =
  "text-headline-sm font-semibold text-on-surface lg:col-span-2 lg:row-start-2 lg:text-headline-lg lg:font-semibold lg:tracking-tight";
export const ERR = "text-body-sm text-error";
export const LIST = "flex flex-col divide-y divide-outline-variant/30";
export const ROW = "flex items-center justify-between gap-3 py-2.5 text-body-md text-on-surface";

export function CancelledTag() {
  return <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-label-md font-medium text-error">Anulada</span>;
}
