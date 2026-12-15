import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { apiJson } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { formatMoney } from "../catalog/money";
import { CashPanel } from "./CashPanel";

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

interface Detail {
  session: Session;
  salesByMethod: Record<string, number>;
  sales: { id: string; paymentMethod: string; totalCents: number; createdAt: string }[];
  expenses: { id: string; amountCents: number; createdAt: string }[];
  customerPayments: { id: string; amountCents: number; method: string; createdAt: string }[];
}

const METHODS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
  account: "A cuenta",
  card: "Tarjeta",
};
const methodLabel = (m: string) => METHODS[m] ?? m;

const date = (iso: string) => formatDate(iso.slice(0, 10));
const time = (iso: string) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

const CARD = "flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card";
const ERR = "text-body-sm text-error";

export function CajaScreen() {
  const sessions = useQuery({
    queryKey: ["cashSessions"],
    queryFn: () => apiJson<Session[]>("/api/cash/sessions"),
  });

  return (
    <div className="flex flex-col gap-5 px-4 pt-4">
      <CashPanel />
      <section aria-label="Sesiones de caja" className={CARD}>
        <h2 className="text-headline-sm font-semibold text-on-surface">Sesiones</h2>
        {sessions.isPending && <p className="text-body-sm text-on-surface-variant">Cargando sesiones...</p>}
        {sessions.isError && (
          <p role="alert" className={ERR}>
            No se pudieron cargar las sesiones.
          </p>
        )}
        {sessions.data?.length === 0 && <p className="text-body-md text-on-surface-variant">Todavía no hay sesiones de caja.</p>}
        <ul className="flex flex-col gap-2">
          {sessions.data?.map((s) => (
            <li key={s.id}>
              <Link
                to={`/caja/${s.id}`}
                className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/40 px-4 py-3 text-body-md text-on-surface"
              >
                <span className="font-semibold">{date(s.openedAt)}</span>
                <span className="text-on-surface-variant">{s.status === "open" ? "Abierta" : "Cerrada"}</span>
                <span>Inicial {formatMoney(s.openingCents)}</span>
                {s.status === "closed" && <span>Diferencia {formatMoney(s.differenceCents ?? 0)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className={`text-right text-on-surface ${strong ? "font-semibold" : ""}`}>{value}</dd>
    </>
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

  return (
    <div className="flex flex-col gap-5 px-4 pt-4">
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
            <h2 className="text-headline-sm font-semibold text-on-surface">
              {date(s.openedAt)} · {s.status === "open" ? "Abierta" : "Cerrada"}
            </h2>
            <dl className="grid grid-cols-2 gap-2 text-body-md">
              <Row label="Apertura" value={`${date(s.openedAt)} ${time(s.openedAt)}`} />
              {s.closedAt && <Row label="Cierre" value={`${date(s.closedAt)} ${time(s.closedAt)}`} />}
              <Row label="Inicial" value={formatMoney(s.openingCents)} />
              {s.status === "closed" && (
                <>
                  <Row label="Contado" value={formatMoney(s.countedCents ?? 0)} />
                  <Row label="Esperado" value={formatMoney(s.expectedCents ?? 0)} />
                  <Row label="Diferencia" value={formatMoney(s.differenceCents ?? 0)} strong />
                </>
              )}
            </dl>
          </section>

          <section aria-label="Ventas por forma de pago" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Ventas por forma de pago</h3>
            {Object.keys(d.salesByMethod).length === 0 ? (
              <p className="text-body-md text-on-surface-variant">Sin ventas.</p>
            ) : (
              <dl className="grid grid-cols-2 gap-2 text-body-md">
                {Object.entries(d.salesByMethod).map(([m, cents]) => (
                  <Row key={m} label={methodLabel(m)} value={formatMoney(cents)} />
                ))}
              </dl>
            )}
          </section>

          <section aria-label="Ventas" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Ventas</h3>
            {d.sales.length === 0 && <p className="text-body-md text-on-surface-variant">Sin ventas.</p>}
            <ul aria-label="Lista de ventas" className="flex flex-col gap-2">
              {d.sales.map((x) => (
                <li key={x.id} className="flex justify-between gap-2 text-body-md text-on-surface">
                  <span>
                    {time(x.createdAt)} · {methodLabel(x.paymentMethod)}
                  </span>
                  <span>{formatMoney(x.totalCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Egresos" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Egresos</h3>
            {d.expenses.length === 0 && <p className="text-body-md text-on-surface-variant">Sin egresos.</p>}
            <ul aria-label="Lista de egresos" className="flex flex-col gap-2">
              {d.expenses.map((x) => (
                <li key={x.id} className="flex justify-between gap-2 text-body-md text-on-surface">
                  <span>{time(x.createdAt)}</span>
                  <span>{formatMoney(x.amountCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Cobros de deuda" className={CARD}>
            <h3 className="text-label-lg text-on-surface">Cobros de deuda</h3>
            {d.customerPayments.length === 0 && <p className="text-body-md text-on-surface-variant">Sin cobros.</p>}
            <ul aria-label="Lista de cobros" className="flex flex-col gap-2">
              {d.customerPayments.map((x) => (
                <li key={x.id} className="flex justify-between gap-2 text-body-md text-on-surface">
                  <span>
                    {time(x.createdAt)} · {methodLabel(x.method)}
                  </span>
                  <span>{formatMoney(x.amountCents)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
