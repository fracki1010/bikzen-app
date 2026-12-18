import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { formatMoney } from "../catalog/money";
import { LoadingState } from "../../components/LoadingState";
import { SplitPaymentEditor } from "./SplitPaymentEditor";
import { splitState, type PaymentPart, type PaymentRow } from "./splitPayments";

interface BikeOption {
  id: string;
  brand: string;
  model: string;
  customerName: string | null;
}

interface JobRow {
  id: string;
  date: string;
  lines: { name: string; salePriceCents: number }[];
  totalSaleCents: number;
  chargedSaleId: string | null;
}

type JobMethod = "cash" | "transfer" | "mercadopago" | "account";

const METHODS: { value: JobMethod; label: string }[] = [
  { value: "cash", label: "Efectivo" },
  { value: "transfer", label: "Transferencia" },
  { value: "mercadopago", label: "Mercado Pago" },
  { value: "account", label: "A cuenta" },
];

const CARD = "flex flex-col gap-3 rounded-2xl bg-surface-container-lowest p-5 shadow-sm ring-1 ring-outline-variant/30";
const FIELD =
  "min-h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
const CHIP = "min-h-11 rounded-full px-4 text-label-lg font-semibold transition-colors";

// Charges the jobs of one bike. Each job is charged once, at its total. "A cuenta" adds it to the owner's debt.
export function JobChargePanel() {
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const [bike, setBike] = useState<BikeOption | null>(null);
  const [method, setMethod] = useState<JobMethod>("cash");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Split payment is per job: only one job at a time has its parts open.
  const [splitJobId, setSplitJobId] = useState<string | null>(null);
  const [rows, setRows] = useState<PaymentRow[]>([]);

  const bikes = useQuery({
    queryKey: ["bikes"],
    queryFn: () => apiJson<BikeOption[]>("/api/bikes"),
  });
  const cash = useQuery({
    queryKey: ["cashCurrent"],
    queryFn: () => apiJson<{ session: { id: string } } | null>("/api/cash/current"),
  });
  const jobs = useQuery({
    queryKey: ["bikeJobs", bike?.id],
    queryFn: () => apiJson<JobRow[]>(`/api/bikes/${bike?.id}/jobs`),
    enabled: bike !== null,
  });

  const cashClosed = cash.isSuccess && cash.data === null;
  const text = term.trim().toLowerCase();
  const results = text === "" ? [] : (bikes.data ?? []).filter((b) => `${b.brand} ${b.model} ${b.customerName ?? ""}`.toLowerCase().includes(text)).slice(0, 6);

  const charge = useMutation({
    mutationFn: async ({ job, parts }: { job: JobRow; parts: PaymentPart[] | null }) => {
      const payBody = parts ? { payments: parts } : { paymentMethod: method };
      const response = await apiFetch(`/api/jobs/${job.id}/charge`, {
        method: "POST",
        body: JSON.stringify(payBody),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo cobrar el trabajo.");
      }
      return job;
    },
    onSuccess: async (job) => {
      setError(null);
      setSplitJobId(null);
      setDone(`Cobrado ${formatMoney(job.totalSaleCents)}`);
      await Promise.all(
        [["bikeJobs"], ["cashCurrent"], ["cashSessions"], ["customerBalances"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo cobrar el trabajo."),
  });

  const pending = (jobs.data ?? []).filter((job) => job.chargedSaleId === null);

  return (
    <section aria-label="Cobrar trabajo" className={CARD}>
      <h2 className="text-label-lg text-on-surface">Bicicleta</h2>
      {bike ? (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-container p-3">
          <span className="text-body-md text-on-surface">
            {bike.brand} {bike.model}
            {bike.customerName && <span className="block text-body-sm text-on-surface-variant">{bike.customerName}</span>}
          </span>
          <button type="button" onClick={() => { setBike(null); setTerm(""); setDone(null); setError(null); }} className="min-h-11 rounded-full px-3 text-label-lg font-medium text-primary hover:bg-surface-container-high">
            Cambiar
          </button>
        </div>
      ) : (
        <>
          <input
            type="search"
            aria-label="Buscar bicicleta"
            placeholder="Marca, modelo o dueño"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className={FIELD}
          />
          {text !== "" && results.length === 0 && <p className="text-body-sm text-on-surface-variant">No encontramos esa bicicleta.</p>}
          <ul aria-label="Resultados de bicicletas" className="flex flex-col gap-2">
            {results.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setBike(b)} className="flex w-full flex-col rounded-xl bg-surface-container p-3 text-left">
                  <span className="text-body-md font-semibold text-on-surface">{b.brand} {b.model}</span>
                  <span className="text-body-sm text-on-surface-variant">{b.customerName ?? "Sin dueño"}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {bike && (
        <>
          {jobs.isPending && <LoadingState rows={1} />}
          {jobs.isSuccess && pending.length === 0 && <p className="text-body-md text-on-surface-variant">No hay trabajos sin cobrar.</p>}
          {pending.length > 0 && (
            <div role="group" aria-label="Forma de pago del trabajo" className="flex flex-wrap gap-2">
              {METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={method === m.value}
                  onClick={() => setMethod(m.value)}
                  className={`${CHIP} ${method === m.value ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface"}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
          <ul aria-label="Trabajos sin cobrar" className="flex flex-col gap-2">
            {pending.map((job) => {
              const splitting = splitJobId === job.id;
              const split = splitting ? splitState(rows, job.totalSaleCents) : null;
              return (
                <li key={job.id} className="flex flex-col gap-2 rounded-xl bg-surface-container p-3">
                  <span className="text-body-sm text-on-surface-variant">{formatDate(job.date)} · {job.lines.map((l) => l.name).join(", ")}</span>
                  {splitting && (
                    <SplitPaymentEditor totalCents={job.totalSaleCents} options={METHODS} rows={rows} onChange={setRows} />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cashClosed || charge.isPending || (splitting && split?.parts == null)}
                      onClick={() => charge.mutate({ job, parts: split?.parts ?? null })}
                      className="min-h-11 rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container disabled:opacity-50"
                    >
                      Cobrar {formatMoney(job.totalSaleCents)}
                    </button>
                    <button
                      type="button"
                      aria-pressed={splitting}
                      onClick={() => {
                        if (splitting) {
                          setSplitJobId(null);
                          return;
                        }
                        const other = METHODS.find((m) => m.value !== method)?.value ?? "transfer";
                        setRows([
                          { method, amount: "" },
                          { method: other, amount: "" },
                        ]);
                        setSplitJobId(job.id);
                      }}
                      className="min-h-11 rounded-full px-4 text-label-lg font-semibold text-primary"
                    >
                      {splitting ? "Cobrar en una sola forma" : "Dividir pago"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {cashClosed && (
            <p role="alert" className="rounded-xl bg-error-container p-3 text-body-sm text-on-error-container">
              La caja está cerrada. Abrila en Caja para cobrar trabajos.
            </p>
          )}
        </>
      )}

      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      {done && <p role="status" className="text-body-sm text-on-surface">{done}</p>}
    </section>
  );
}
