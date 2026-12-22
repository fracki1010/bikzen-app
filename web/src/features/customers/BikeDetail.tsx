import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PhotoGallery } from "../photos/PhotoGallery";
import { Link, useParams } from "react-router";
import { Drawer } from "../../components/Drawer";
import { JobForm } from "./JobForm";
import { apiFetch } from "../../lib/api";
import { formatMoney } from "../catalog/money";
import { formatDate } from "../../lib/format";
import { BikeSharePanel } from "./BikeSharePanel";
import { ChipFilter, type ChipOption } from "../../components/ChipFilter";
import { firstOfMonth, lastOfPreviousMonth, previousMonthStart, shiftDays, todayArg } from "../../lib/dateRanges";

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

const FIELD =
  "min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

type PeriodKey = "all" | "today" | "month" | "previousMonth" | "last90" | "custom";

// Date ranges are inclusive, in Argentina time. "all" and "custom" have no fixed range.
const PERIOD_RANGES: Partial<Record<PeriodKey, () => { from: string; to: string }>> = {
  today: () => ({ from: todayArg(), to: todayArg() }),
  month: () => ({ from: firstOfMonth(todayArg()), to: todayArg() }),
  previousMonth: () => ({ from: previousMonthStart(todayArg()), to: lastOfPreviousMonth(todayArg()) }),
  last90: () => ({ from: shiftDays(todayArg(), -90), to: todayArg() }),
};

const PERIOD_OPTIONS: ChipOption<PeriodKey>[] = [
  { value: "all", label: "Todas" },
  { value: "today", label: "Hoy" },
  { value: "month", label: "Este mes" },
  { value: "previousMonth", label: "Mes pasado" },
  { value: "last90", label: "Últimos 90 días" },
  { value: "custom", label: "Rango" },
];

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// Markup follows the Stitch screen "Bikzen - Ficha de bicicleta".
// A quick service sold at the counter for this bike (see the sales API).
interface BikeService {
  saleId: string;
  createdAt: string;
  description: string;
  priceCents: number;
}

export function BikeDetail() {
  const { bikeId = "" } = useParams();
  const [registering, setRegistering] = useState(false);

  const bike = useQuery({
    queryKey: ["bike", bikeId],
    queryFn: () => getJson<BikeDetailData>(`/api/bikes/${bikeId}`),
  });

  const jobs = useQuery({
    queryKey: ["jobs", bikeId],
    queryFn: () => getJson<Job[]>(`/api/bikes/${bikeId}/jobs`),
  });

  const services = useQuery({
    queryKey: ["bikeServices", bikeId],
    queryFn: () => getJson<BikeService[]>(`/api/bikes/${bikeId}/services`),
  });

  const [service, setService] = useState("");
  const [period, setPeriod] = useState<PeriodKey>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // Quick chips fill the range; "Rango" keeps the last range so the dates can be edited from it.
  function choosePeriod(next: PeriodKey) {
    setPeriod(next);
    const range = PERIOD_RANGES[next]?.();
    if (range) {
      setFrom(range.from);
      setTo(range.to);
    }
  }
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
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-2 lg:max-w-none">
          <Link
            to="/bikes"
            className="-ml-2 flex min-h-11 min-w-11 items-center gap-2 rounded-lg px-2 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
          >
            <span className="material-symbols-outlined text-on-surface" aria-hidden="true">arrow_back</span>
            <span className="text-headline-sm font-bold tracking-tight text-on-surface">Bicicletas</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-3 pb-36 lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start lg:gap-6 lg:pb-8">
        <div className="flex flex-col gap-4">
        <section className="flex flex-col pt-1 pb-1">
          <h1 className="text-headline-lg font-bold tracking-tight text-on-surface">
            {brand} {model}
          </h1>
          {identifier && <p className="mt-0.5 text-body-md text-on-surface-variant">Cuadro #{identifier}</p>}
        </section>

        <section className="grid grid-cols-1 gap-3">
          {customerName && (
            <Link
              to={`/customers/${customerId}`}
              className="flex min-h-11 items-center justify-between rounded-xl bg-surface-container-lowest p-4 ring-1 ring-outline-variant/40 transition-all duration-150 hover:bg-surface-container-low active:scale-[0.99]"
            >
              <div>
                <span className="block text-label-md text-on-surface-variant">Dueño</span>
                <span className="mt-0.5 block text-headline-sm text-primary">{customerName}</span>
              </div>
              <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">chevron_right</span>
            </Link>
          )}
          <div className="rounded-xl bg-surface-container-lowest p-4 ring-1 ring-outline-variant/40">
            <span className="block text-label-md text-on-surface-variant">Total gastado</span>
            <p className="mt-1 text-headline-lg font-bold tabular-nums text-on-surface">{formatMoney(totalSpentCents)}</p>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setRegistering(true)}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-container px-4 py-2.5 text-label-lg text-on-primary transition-all duration-150 hover:bg-primary active:scale-95"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
            <span>Registrar trabajo</span>
          </button>
          <Link
            to={`/bikes/${bikeId}/edit`}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface-container-lowest px-4 py-2.5 text-label-lg text-on-surface ring-1 ring-outline-variant transition-all duration-150 hover:bg-surface-container active:scale-95"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">edit</span>
            <span>Editar bici</span>
          </Link>
        </section>

        <BikeSharePanel bikeId={bikeId} bikeName={`${brand} ${model}`} />

        <PhotoGallery owner={{ bikeId }} />
        </div>

        <section className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-headline-sm text-on-surface">Historial</h2>
            <span className="text-label-md text-on-surface-variant">
              {jobs.data?.length ?? 0} {jobs.data?.length === 1 ? "trabajo" : "trabajos"}
            </span>
          </div>

          {jobs.data?.length === 0 && <p className="text-body-md text-on-surface-variant">Todavía no hay trabajos.</p>}
          {jobs.data && jobs.data.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 flex flex-col gap-1.5">
                <label htmlFor="filtro-servicio" className="text-label-lg text-on-surface-variant">
                  Servicio
                </label>
                <input
                  id="filtro-servicio"
                  type="search"
                  placeholder="Nombre del servicio"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className={FIELD}
                />
              </div>
              <div className="col-span-2">
                <ChipFilter label="Período" options={PERIOD_OPTIONS} value={period} onChange={choosePeriod} />
              </div>
              {period === "custom" && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="filtro-desde" className="text-label-lg text-on-surface-variant">
                      Desde
                    </label>
                    <input id="filtro-desde" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={FIELD} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="filtro-hasta" className="text-label-lg text-on-surface-variant">
                      Hasta
                    </label>
                    <input id="filtro-hasta" type="date" value={to} onChange={(e) => setTo(e.target.value)} className={FIELD} />
                  </div>
                </>
              )}
            </div>
          )}
          {jobs.data && jobs.data.length > 0 && visibleJobs.length === 0 && (
            <p className="text-body-md text-on-surface-variant">Ningún trabajo coincide con los filtros.</p>
          )}

          <ul aria-label="Historial de trabajos" className="divide-y divide-surface-container rounded-xl bg-surface-container-lowest ring-1 ring-outline-variant/40">
            {visibleJobs.map((job) => (
              <li key={job.id}>
                <Link
                  to={`/jobs/${job.id}`}
                  className="flex min-h-11 items-center justify-between p-4 transition-colors duration-150 hover:bg-surface-container-low active:bg-surface-container"
                >
                  <div className="pr-3">
                    <span className="block text-label-md text-on-surface-variant">{formatDate(job.date)}</span>
                    <span className="mt-0.5 block text-body-lg font-medium text-on-surface">
                      {job.lines.map((line) => line.name).join(", ")}
                    </span>
                  </div>
                  <span className="shrink-0 text-headline-sm tabular-nums text-on-surface">{formatMoney(job.totalSaleCents)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {services.data && services.data.length > 0 && (
            <>
              <h3 className="text-label-lg text-on-surface">Servicios rápidos</h3>
              <ul
                aria-label="Servicios rápidos de la bici"
                className="divide-y divide-surface-container rounded-xl bg-surface-container-lowest ring-1 ring-outline-variant/40"
              >
                {services.data.map((service) => (
                  <li key={`${service.saleId}-${service.description}`} className="flex min-h-11 items-center justify-between p-4">
                    <div className="pr-3">
                      <span className="block text-label-md text-on-surface-variant">
                        {new Date(service.createdAt).toLocaleDateString("es-AR")}
                      </span>
                      <span className="mt-0.5 block text-body-lg font-medium text-on-surface">{service.description}</span>
                    </div>
                    <span className="shrink-0 text-headline-sm tabular-nums text-on-surface">
                      {formatMoney(service.priceCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <Drawer open={registering} title="Registrar trabajo" onClose={() => setRegistering(false)}>
        {registering && <JobForm bikeId={bikeId} embedded onSaved={() => setRegistering(false)} />}
      </Drawer>
    </>
  );
}
