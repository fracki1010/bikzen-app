import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { PhotoGallery } from "../photos/PhotoGallery";
import { PricingEditor } from "./PricingEditor";
import { formatDate } from "../../lib/format";
import { LoadingState } from "../../components/LoadingState";
import { formatMoney } from "../catalog/money";
import type { Role } from "../catalog/CatalogScreen";

interface JobDetailData {
  id: string;
  bikeId: string;
  date: string;
  notes: string | null;
  detail: string | null;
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
      <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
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
        <div className="flex flex-col gap-5 px-4 pt-4 pb-6 lg:mx-auto lg:max-w-3xl">
          <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">
            Trabajo del {formatDate(job.data.date)}
          </h1>

          <section className="flex flex-col gap-2 rounded-xl bg-surface-container-lowest p-5 shadow-card">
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

          <DetailEditor key={job.data.id} jobId={job.data.id} initial={job.data.detail ?? ""} />
          <PhotoGallery owner={{ jobId: job.data.id }} />
          {role === "admin" && <PricingEditor jobId={job.data.id} />}

          {job.data.notes && (
            <section className="rounded-xl bg-surface-container-lowest p-5 shadow-card">
              <h2 className="mb-1 text-label-lg text-on-surface-variant">Notas internas</h2>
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

// The owner-facing detail. Editable after the job is registered; the owner sees it in the shared ficha.
function DetailEditor({ jobId, initial }: { jobId: string; initial: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setStatus(null);
    setError(null);
    try {
      await apiJson(`/api/jobs/${jobId}`, { method: "PATCH", body: JSON.stringify({ detail: draft.trim() || null }) });
      await queryClient.invalidateQueries({ queryKey: ["job", jobId] });
      setStatus("Detalle guardado.");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo guardar el detalle.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
      <label htmlFor="detalle-trabajo" className="text-label-lg text-on-surface-variant">
        Detalle para el cliente
      </label>
      <textarea
        id="detalle-trabajo"
        rows={3}
        className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button
        type="button"
        disabled={saving}
        onClick={save}
        className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container text-label-lg font-semibold text-on-primary disabled:opacity-50"
      >
        Guardar detalle
      </button>
      {status && <p role="status" className="text-body-sm text-on-surface-variant">{status}</p>}
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
    </section>
  );
}
