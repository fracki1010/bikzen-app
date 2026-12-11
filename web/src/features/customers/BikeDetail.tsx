import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { formatMoney } from "../catalog/money";
import { formatDate } from "../../lib/format";
import { BikeSharePanel } from "./BikeSharePanel";

interface BikeDetailData {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
  customerId: string;
  customerName: string | null;
  totalSpentCents: number;
}

interface Job {
  id: string;
  date: string;
  lines: { name: string; salePriceCents: number }[];
  totalSaleCents: number;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function BikeDetail() {
  const { bikeId = "" } = useParams();

  const bike = useQuery({
    queryKey: ["bike", bikeId],
    queryFn: () => getJson<BikeDetailData>(`/api/bikes/${bikeId}`),
  });

  const jobs = useQuery({
    queryKey: ["jobs", bikeId],
    queryFn: () => getJson<Job[]>(`/api/bikes/${bikeId}/jobs`),
  });

  const [service, setService] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const visibleJobs = useMemo(() => {
    const term = service.trim().toLowerCase();
    return (jobs.data ?? []).filter(
      (job) =>
        (term === "" || job.lines.some((line) => line.name.toLowerCase().includes(term))) &&
        (from === "" || job.date >= from) &&
        (to === "" || job.date <= to),
    );
  }, [jobs.data, service, from, to]);

  if (bike.isPending) return <p className="p-4">Cargando bici…</p>;
  if (bike.isError) return <p className="p-4 text-error" role="alert">No se pudo cargar la bici.</p>;

  const { brand, model, identifier, customerId, customerName, totalSpentCents } = bike.data;

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface-container-low px-4 py-2">
        <Link
          to="/bikes"
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">Bicicletas</span>
        </Link>
      </header>

      <div className="flex flex-col gap-5 px-4 pt-4 pb-36">
        <section className="flex flex-col gap-1 rounded-xl bg-surface-container-lowest p-5 shadow-sm">
          <h1 className="text-headline-lg font-semibold text-on-surface">
            {brand} {model}
          </h1>
          {identifier && <p className="text-body-lg text-on-surface-variant">{identifier}</p>}
          {customerName && (
            <Link
              to={`/customers/${customerId}`}
              className="mt-2 flex min-h-11 items-center gap-2 text-label-lg text-primary"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">person</span>
              Dueño: {customerName}
            </Link>
          )}
          <Link
            to={`/bikes/${bikeId}/edit`}
            className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-primary text-label-lg font-semibold text-primary"
          >
            Editar bici
          </Link>
        </section>

        <section className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-5 shadow-sm">
          <span className="text-body-lg text-on-surface-variant">Total gastado en esta bici</span>
          <span className="text-headline-sm font-semibold text-on-surface">{formatMoney(totalSpentCents)}</span>
        </section>

        <BikeSharePanel bikeId={bikeId} bikeName={`${brand} ${model}`} />

        <section className="flex flex-col gap-3">
          <h2 className="text-headline-sm font-semibold text-on-surface">Historial de trabajos</h2>
          {jobs.data?.length === 0 && (
            <p className="text-body-md text-on-surface-variant">Todavía no hay trabajos.</p>
          )}
          {jobs.data && jobs.data.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="filtro-servicio" className="text-label-lg text-on-surface-variant">
                  Servicio
                </label>
                <input
                  id="filtro-servicio"
                  type="search"
                  placeholder="Nombre del servicio"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="filtro-desde" className="text-label-lg text-on-surface-variant">
                    Desde
                  </label>
                  <input
                    id="filtro-desde"
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="filtro-hasta" className="text-label-lg text-on-surface-variant">
                    Hasta
                  </label>
                  <input
                    id="filtro-hasta"
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>
              {visibleJobs.length === 0 && (
                <p className="text-body-md text-on-surface-variant">Ningún trabajo coincide con los filtros.</p>
              )}
            </div>
          )}
          <ul aria-label="Historial de trabajos" className="flex flex-col gap-2.5">
            {visibleJobs.map((job) => (
              <li key={job.id}>
                <Link
                  to={`/jobs/${job.id}`}
                  className="flex flex-col gap-0.5 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5"
                >
                  <span className="text-body-lg font-medium text-on-surface">{formatDate(job.date)}</span>
                  <span className="text-body-sm text-on-surface-variant">
                    {job.lines.map((line) => line.name).join(", ")}
                  </span>
                  <span className="text-label-lg font-semibold text-on-surface">
                    Total {formatMoney(job.totalSaleCents)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm">
          <Link
            to={`/bikes/${bikeId}/jobs/new`}
            className="flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-on-primary shadow-sm transition-all duration-150 hover:bg-primary active:scale-[0.98]"
          >
            Registrar trabajo
          </Link>
        </div>
      </div>
    </>
  );
}
