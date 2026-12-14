import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api";
import { LoadingState } from "../../components/LoadingState";

interface BikeRow {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
  customerId: string;
  customerName: string | null;
}

const SELECT =
  "w-full min-h-[44px] appearance-none pl-3.5 pr-9 py-2.5 bg-surface-container-lowest text-on-surface text-label-lg rounded-xl border border-outline-variant/60 focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-container/20 transition-colors cursor-pointer";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

const byName = (a: string, b: string) => a.localeCompare(b, "es");

// Every bike in the workshop. Each card opens the bike's ficha.
// Markup follows the Stitch screen "Bikzen - Bicicletas".
export function BikesPanel() {
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [owner, setOwner] = useState("");

  const bikes = useQuery({
    queryKey: ["bikes"],
    queryFn: () => getJson<BikeRow[]>("/api/bikes"),
  });

  const brands = useMemo(
    () => [...new Set((bikes.data ?? []).map((bike) => bike.brand))].sort(byName),
    [bikes.data],
  );
  const owners = useMemo(
    () => [...new Set((bikes.data ?? []).flatMap((bike) => (bike.customerName ? [bike.customerName] : [])))].sort(byName),
    [bikes.data],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (bikes.data ?? []).filter((bike) => {
      if (brand !== "" && bike.brand !== brand) return false;
      if (owner !== "" && bike.customerName !== owner) return false;
      if (term === "") return true;
      const haystack = `${bike.brand} ${bike.model} ${bike.customerName ?? ""} ${bike.identifier ?? ""}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [bikes.data, search, brand, owner]);

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md">
        <div className="flex min-h-[56px] w-full items-center justify-between px-4 py-2">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[26px] text-primary" aria-hidden="true">pedal_bike</span>
            <span className="text-headline-sm font-bold tracking-tight text-on-surface">Bikzen</span>
          </div>
          <Link
            to="/perfil"
            aria-label="Perfil"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
          >
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">account_circle</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-lg flex-col px-4 pt-3 pb-28 lg:max-w-none lg:pb-6">
        <div className="mb-4">
          <h1 className="text-headline-lg font-bold tracking-tight text-on-surface">Bicicletas</h1>
        </div>

        {bikes.isPending && <LoadingState rows={3} />}
        {bikes.isError && (
          <p className="text-error" role="alert">
            No se pudieron cargar las bicicletas.
          </p>
        )}

        {bikes.isSuccess && (
          <>
            <section aria-label="Búsqueda y filtros" className="mb-5 space-y-3">
              <div className="relative">
                <span
                  className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[20px] text-on-surface-variant"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  id="bike-search"
                  type="search"
                  aria-label="Buscar bicicleta"
                  placeholder="Buscar bicicleta"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-outline-variant/60 bg-surface-container-lowest py-2.5 pr-4 pl-11 text-body-md text-on-surface transition-colors placeholder:text-on-surface-variant/70 focus:border-primary-container focus:ring-2 focus:ring-primary-container/20 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <select
                    id="brand-filter"
                    aria-label="Filtrar por marca"
                    className={SELECT}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                  >
                    <option value="">Marca</option>
                    {brands.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <span
                    className="material-symbols-outlined pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[20px] text-on-surface-variant"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </div>
                <div className="relative">
                  <select
                    id="owner-filter"
                    aria-label="Filtrar por dueño"
                    className={SELECT}
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                  >
                    <option value="">Dueño</option>
                    {owners.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <span
                    className="material-symbols-outlined pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[20px] text-on-surface-variant"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </div>
              </div>
            </section>

            {bikes.data.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <span className="material-symbols-outlined mb-2 text-[36px] text-on-surface-variant/50" aria-hidden="true">pedal_bike</span>
                <p className="text-body-md text-on-surface-variant">Todavía no hay bicicletas cargadas</p>
              </div>
            )}
            {bikes.data.length > 0 && visible.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <span className="material-symbols-outlined mb-2 text-[36px] text-on-surface-variant/50" aria-hidden="true">search_off</span>
                <p className="text-body-md text-on-surface-variant">Ninguna bicicleta coincide con los filtros</p>
              </div>
            )}

            <ul aria-label="Lista de bicicletas" className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 xl:grid-cols-3">
              {visible.map((bike) => (
                <li key={bike.id}>
                  <Link
                    to={`/bikes/${bike.id}`}
                    className="flex w-full min-h-[68px] items-center justify-between gap-3 rounded-xl border border-outline-variant/60 bg-surface-container-lowest px-4 py-3.5 transition-all duration-150 hover:bg-surface-container-low active:scale-[0.99]"
                  >
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-body-lg font-semibold text-on-surface">
                        {bike.brand} {bike.model}
                      </h2>
                      {bike.customerName && (
                        <p className="mt-0.5 truncate text-body-md text-on-surface-variant">{bike.customerName}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {bike.identifier && (
                        <span className="text-label-md text-on-surface-variant/80">Cuadro #{bike.identifier}</span>
                      )}
                      <span className="material-symbols-outlined text-[20px] text-on-surface-variant/70" aria-hidden="true">chevron_right</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
