import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { LoadingState } from "../../components/LoadingState";
import { formatMoney } from "../catalog/money";
import type { Role } from "../catalog/CatalogScreen";

interface JobDetailData {
  id: string;
  bikeId: string;
  date: string;
  notes: string | null;
  lines: { name: string; salePriceCents: number }[];
  totalSaleCents: number;
}

interface JobCosting {
  totalCostCents: number;
  totalProfitCents: number;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function JobDetail({ role }: { role: Role }) {
  const { jobId = "" } = useParams();

  const job = useQuery({
    queryKey: ["job", jobId],
    queryFn: () => getJson<JobDetailData>(`/api/jobs/${jobId}`),
  });

  // Costing is admin-only: staff never triggers this request.
  const costing = useQuery({
    queryKey: ["jobCosting", jobId],
    queryFn: () => getJson<JobCosting>(`/api/jobs/${jobId}/costing`),
    enabled: role === "admin",
  });

  const backTo = job.data ? `/bikes/${job.data.bikeId}` : "/customers";

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface-container-low px-4 py-2">
        <Link
          to={backTo}
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">Bici</span>
        </Link>
      </header>

      {job.isPending && (
        <div className="px-4 pt-4">
          <LoadingState rows={2} />
        </div>
      )}
      {job.isError && (
        <p className="p-4 text-error" role="alert">
          No se pudo cargar el trabajo.
        </p>
      )}

      {job.isSuccess && (
        <div className="flex flex-col gap-5 px-4 pt-4 pb-6">
          <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">
            Trabajo del {formatDate(job.data.date)}
          </h1>

          <section className="flex flex-col gap-2 rounded-xl bg-surface-container-lowest p-5 shadow-sm">
            <h2 className="text-label-lg text-on-surface-variant">Servicios</h2>
            <ul aria-label="Servicios" className="flex flex-col divide-y divide-outline-variant/40">
              {job.data.lines.map((line, index) => (
                <li key={index} className="flex min-h-11 items-center justify-between gap-3 py-2">
                  <span className="text-body-lg text-on-surface">{line.name}</span>
                  <span className="shrink-0 text-body-md font-medium text-on-surface">
                    {formatMoney(line.salePriceCents)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-outline-variant/40 pt-3">
              <span className="text-label-lg text-on-surface-variant">Total</span>
              <span className="text-headline-sm font-semibold text-on-surface">
                {formatMoney(job.data.totalSaleCents)}
              </span>
            </div>
          </section>

          {job.data.notes && (
            <section className="rounded-xl bg-surface-container-lowest p-5 shadow-sm">
              <h2 className="mb-1 text-label-lg text-on-surface-variant">Notas</h2>
              <p className="text-body-md text-on-surface">{job.data.notes}</p>
            </section>
          )}

          {role === "admin" && costing.data && (
            <dl className="flex flex-col gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5 text-body-md">
              <div className="flex items-center justify-between">
                <dt className="text-on-surface-variant">Costo</dt>
                <dd className="font-medium text-on-surface">{formatMoney(costing.data.totalCostCents)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-on-surface-variant">Ganancia</dt>
                <dd className="font-medium text-on-surface">{formatMoney(costing.data.totalProfitCents)}</dd>
              </div>
            </dl>
          )}
        </div>
      )}
    </>
  );
}
