import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";
import { BrandHeader } from "../../components/BrandHeader";
import { formatMoney } from "./money";
import { LoadingState } from "../../components/LoadingState";

export type Role = "admin" | "staff";

interface ServiceSummary {
  id: string;
  name: string;
  active: boolean;
  salePriceCents: number;
}

interface ServiceCosting {
  id: string;
  costCents: number;
  profitCents: number;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function CatalogScreen({ role }: { role: Role }) {
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => getJson<ServiceSummary[]>("/api/services"),
  });

  // Costing is admin-only: staff never triggers these requests.
  const costings = useQueries({
    queries:
      role === "admin"
        ? (services.data ?? []).map((service) => ({
            queryKey: ["costing", service.id],
            queryFn: () => getJson<ServiceCosting>(`/api/services/${service.id}/costing`),
          }))
        : [],
  });

  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (services.data ?? []).filter((service) => term === "" || service.name.toLowerCase().includes(term));
  }, [services.data, search]);

  if (services.isPending)
    return (
      <>
        <BrandHeader />
        <div className="px-4 pt-4">
          <LoadingState rows={3} />
        </div>
      </>
    );
  if (services.isError)
    return (
      <p className="p-4 text-error" role="alert">
        No se pudieron cargar los servicios.
      </p>
    );

  return (
    <>
      <BrandHeader />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Catálogo</h1>

          {role === "admin" && (
            <Link
              to="/catalog/services/new"
              className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99] lg:px-6"
            >
              Nuevo servicio
            </Link>
          )}
        </div>

        {services.data.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="buscar-servicio" className="text-label-lg text-on-surface-variant">
              Buscar servicio
            </label>
            <input
              id="buscar-servicio"
              type="search"
              placeholder="Nombre del servicio"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        )}

        {services.data.length > 0 && visible.length === 0 && (
          <section className="flex flex-col items-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
            <p className="text-body-md font-medium text-on-surface-variant">Ningún servicio coincide con la búsqueda</p>
          </section>
        )}

        {services.data.length === 0 ? (
          <section className="flex flex-col items-center justify-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant">
              <span className="material-symbols-outlined" aria-hidden="true">
                menu_book
              </span>
            </div>
            <p className="text-body-md font-medium text-on-surface-variant">Todavía no hay servicios cargados</p>
          </section>
        ) : (
          <ul className="flex flex-col gap-2.5 lg:grid lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
            {visible.map((service) => {
              const costing = role === "admin" ? costings[(services.data ?? []).indexOf(service)]?.data : undefined;
              return (
                <li key={service.id}>
                  {/* The whole card is the link, so any part of it opens the service. */}
                  <Link
                    to={`/services/${service.id}`}
                    className="flex flex-col gap-2 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5 transition-transform active:scale-[0.99]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-body-lg font-medium text-on-surface">{service.name}</span>
                      <span className="shrink-0 text-label-lg font-semibold text-on-surface">
                        {formatMoney(service.salePriceCents)}
                      </span>
                    </div>
                    {role === "admin" && costing && (
                      <dl className="flex gap-4 text-body-sm text-on-surface-variant">
                        <div className="flex gap-1">
                          <dt>Costo</dt>
                          <dd>{formatMoney(costing.costCents)}</dd>
                        </div>
                        <div className="flex gap-1">
                          <dt>Ganancia</dt>
                          <dd>{formatMoney(costing.profitCents)}</dd>
                        </div>
                      </dl>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
