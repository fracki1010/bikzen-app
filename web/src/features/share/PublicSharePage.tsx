import { useQuery } from "@tanstack/react-query";
import { formatDate } from "../../lib/format";
import { formatMoney } from "../catalog/money";

interface SharedJob {
  date: string;
  detail: string | null;
  services: string[];
  amountCents: number;
}

interface SharedBike {
  brand: string;
  model: string;
  identifier: string | null;
  jobs: SharedJob[];
  totalSpentCents: number;
}

class NotFoundError extends Error {}

// Public and read-only: opened from the owner's link, no sign-in and no navigation.
// Markup follows the Stitch screen "Ficha de tu bicicleta"; the per-job detail is added under each service.
export function PublicSharePage({ token }: { token: string }) {
  const bike = useQuery({
    queryKey: ["publicShare", token],
    retry: false,
    queryFn: async () => {
      const response = await fetch(`/api/public/share/${encodeURIComponent(token)}`);
      if (response.status === 404) throw new NotFoundError();
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      return (await response.json()) as SharedBike;
    },
  });

  return (
    <main className="min-h-dvh w-full bg-surface pb-10 text-on-surface">
      <header className="sticky top-0 z-10 w-full bg-surface/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary-container/10 text-primary-container">
              <span className="material-symbols-outlined" aria-hidden="true">pedal_bike</span>
            </div>
            <span className="text-headline-sm font-bold tracking-tight">Bikzen</span>
          </div>
          <span className="rounded-full bg-surface-container px-2.5 py-1 text-label-sm text-on-surface-variant">
            Ficha de tu bicicleta
          </span>
        </div>
      </header>

      <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-5">
        {bike.isPending && <p className="text-body-md text-on-surface-variant">Cargando ficha…</p>}

        {bike.isError && (
          <section className="rounded-xl bg-surface-container-lowest p-5 ring-1 ring-outline-variant/40" role="alert">
            <p className="text-body-lg font-medium">
              {bike.error instanceof NotFoundError
                ? "Este link no está disponible."
                : "No se pudo cargar la ficha."}
            </p>
            <p className="mt-1 text-body-md text-on-surface-variant">Pedile al taller un link nuevo.</p>
          </section>
        )}

        {bike.isSuccess && (
          <>
            <section className="flex flex-col gap-1 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5">
              <p className="mb-1 text-label-md text-on-surface-variant">Bicicleta registrada</p>
              <div className="flex items-start justify-between gap-3">
                <h1 className="text-headline-md font-bold tracking-tight">
                  {bike.data.brand} {bike.data.model}
                </h1>
                {bike.data.identifier && (
                  <span className="shrink-0 rounded-lg bg-secondary-container px-2.5 py-1 text-label-md text-on-secondary-container">
                    Cuadro #{bike.data.identifier}
                  </span>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5">
              <h2 className="mb-4 text-headline-sm text-on-surface">Servicios realizados</h2>
              {bike.data.jobs.length === 0 && (
                <p className="text-body-md text-on-surface-variant">Todavía no hay servicios registrados.</p>
              )}
              <ul className="flex flex-col divide-y divide-surface-container">
                {bike.data.jobs.map((job, index) => (
                  <li key={`${job.date}-${index}`} className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-label-md text-on-surface-variant">{formatDate(job.date)}</span>
                      <span className="text-body-md font-medium text-on-surface">{job.services.join(" · ")}</span>
                      {job.detail && (
                        <span className="whitespace-pre-line text-body-sm text-on-surface-variant">{job.detail}</span>
                      )}
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-label-lg font-semibold text-on-surface">
                      {formatMoney(job.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex items-center justify-between gap-4 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5">
              <p className="text-body-md text-on-surface-variant">Total gastado en esta bici</p>
              <p className="whitespace-nowrap text-headline-lg font-bold tracking-tight text-primary-container">
                {formatMoney(bike.data.totalSpentCents)}
              </p>
            </section>

            <p className="text-center text-body-sm text-outline">Ficha de solo lectura</p>
          </>
        )}
      </div>
    </main>
  );
}
