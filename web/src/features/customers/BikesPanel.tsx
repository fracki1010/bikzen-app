import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api";
import { BrandHeader } from "../../components/BrandHeader";
import { LoadingState } from "../../components/LoadingState";

interface BikeRow {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
  customerId: string;
  customerName: string | null;
}

const FIELD =
  "min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

const byName = (a: string, b: string) => a.localeCompare(b, "es");

// Same empty-state card used by Catálogo, Clientes and Stock.
function EmptyNotice({ icon, message }: { icon: string; message: string }) {
  return (
    <section className="flex flex-col items-center justify-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant">
        <span className="material-symbols-outlined" aria-hidden="true">{icon}</span>
      </div>
      <p className="text-body-md font-medium text-on-surface-variant">{message}</p>
    </section>
  );
}

// Every bike in the workshop. Each card opens the bike's ficha.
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
      <BrandHeader />

      <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
        <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Bicicletas</h1>

        {bikes.isPending && <LoadingState rows={3} />}
        {bikes.isError && (
          <p className="text-error" role="alert">
            No se pudieron cargar las bicicletas.
          </p>
        )}

        {bikes.isSuccess && (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="buscar-bicicleta" className="text-label-lg text-on-surface-variant">
                Buscar bicicleta
              </label>
              <input
                id="buscar-bicicleta"
                type="search"
                className={FIELD}
                placeholder="Marca, modelo, dueño o identificador"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="filtro-marca" className="text-label-lg text-on-surface-variant">
                  Marca
                </label>
                <select id="filtro-marca" className={FIELD} value={brand} onChange={(e) => setBrand(e.target.value)}>
                  <option value="">Todas</option>
                  {brands.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="filtro-dueno" className="text-label-lg text-on-surface-variant">
                  Dueño
                </label>
                <select id="filtro-dueno" className={FIELD} value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <option value="">Todos</option>
                  {owners.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {bikes.data.length === 0 && (
              <EmptyNotice icon="pedal_bike" message="Todavía no hay bicicletas cargadas" />
            )}
            {bikes.data.length > 0 && visible.length === 0 && (
              <EmptyNotice icon="search_off" message="Ninguna bicicleta coincide con los filtros" />
            )}

            <ul className="flex flex-col gap-2.5">
              {visible.map((bike) => (
                <li key={bike.id}>
                  <Link
                    to={`/bikes/${bike.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5 transition-transform active:scale-[0.99]"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-body-lg font-medium text-on-surface">
                        {bike.brand} {bike.model}
                      </span>
                      {bike.customerName && (
                        <span className="truncate text-body-sm text-on-surface-variant">{bike.customerName}</span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-body-sm text-on-surface-variant">
                      {bike.identifier && <span>{bike.identifier}</span>}
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
                    </span>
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
