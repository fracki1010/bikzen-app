import { Link } from "react-router";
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
export const CHECKED_METHODS = ["transfer", "mercadopago"] as const;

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
  account: "A cuenta",
  card: "Tarjeta",
  mixed: "Pago dividido",
};
export const methodLabel = (m: string) => METHODS[m] ?? m;

// Argentine day of the instant: a sale at 22:00 is stored with the next day in UTC.
export const date = (iso: string) => formatDate(dayArg(iso));
export const time = (iso: string) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: ARG_TIME_ZONE });

export const CARD = "flex flex-col gap-4 rounded-2xl bg-surface-container-lowest p-5 shadow-card";
export const ERR = "text-body-sm text-error";
export const LIST = "flex flex-col divide-y divide-outline-variant/30";
export const ROW = "flex items-center justify-between gap-3 py-2.5 text-body-md text-on-surface";

export function CancelledTag() {
  return <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-label-md font-medium text-error">Anulada</span>;
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="flex min-h-11 w-fit items-center gap-2 rounded-xl px-2 text-on-surface hover:bg-surface-container">
      <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
      <span className="text-headline-sm font-bold tracking-tight">{label}</span>
    </Link>
  );
}
