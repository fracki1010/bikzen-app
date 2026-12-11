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
    <main className="min-h-dvh bg-surface px-4 py-6 pb-10 text-on-surface">
      <header className="mx-auto flex max-w-md items-center gap-2 pb-5">
        <img src="/bikzen-logo.svg" alt="" className="size-8" />
        <span className="text-headline-sm font-bold tracking-tight">Bikzen</span>
      </header>

      <div className="mx-auto flex max-w-md flex-col gap-4">
        {bike.isPending && <p className="text-body-md text-on-surface-variant">Cargando ficha…</p>}

        {bike.isError && (
          <section className="rounded-xl bg-surface-container-lowest p-5 shadow-sm" role="alert">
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
            <section className="flex flex-col gap-1 rounded-xl bg-surface-container-lowest p-5 shadow-sm">
              <h1 className="text-headline-md font-semibold tracking-tight">
                {bike.data.brand} {bike.data.model}
              </h1>
              {bike.data.identifier && (
                <p className="text-body-md text-on-surface-variant">{bike.data.identifier}</p>
              )}
            </section>

            <section className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-sm">
              <h2 className="text-headline-sm font-semibold">Servicios realizados</h2>
              {bike.data.jobs.length === 0 && (
                <p className="text-body-md text-on-surface-variant">Todavía no hay servicios registrados.</p>
              )}
              <ul className="flex flex-col divide-y divide-outline-variant/40">
                {bike.data.jobs.map((job, index) => (
                  <li key={`${job.date}-${index}`} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-body-sm text-on-surface-variant">{formatDate(job.date)}</span>
                      <span className="text-body-md">{job.services.join(" · ")}</span>
                      {job.detail && <span className="whitespace-pre-line text-body-sm text-on-surface-variant">{job.detail}</span>}
                    </div>
                    <span className="shrink-0 text-label-lg font-semibold">{formatMoney(job.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex items-center justify-between rounded-xl bg-primary-container p-5 text-on-primary shadow-sm">
              <span className="text-body-lg">Total gastado en esta bici</span>
              <span className="text-headline-sm font-semibold">{formatMoney(bike.data.totalSpentCents)}</span>
            </section>

            <p className="text-center text-body-sm text-on-surface-variant">Ficha de solo lectura</p>
          </>
        )}
      </div>
    </main>
  );
}
