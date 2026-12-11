import { useState } from "react";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";
import { BrandHeader } from "../../components/BrandHeader";
import { formatPhone } from "./phone";

interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  active: boolean;
}

const FIELD =
  "min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// Same empty-state card used by Catálogo and Stock.
function EmptyNotice({ icon, message }: { icon: string; message: string }) {
  return (
    <section className="flex flex-col items-center justify-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant">
        <span className="material-symbols-outlined" aria-hidden="true">
          {icon}
        </span>
      </div>
      <p className="text-body-md font-medium text-on-surface-variant">{message}</p>
    </section>
  );
}

export function CustomerPanel() {
  const [query, setQuery] = useState("");
  const trimmed = query.trim();

  const customers = useQuery({
    queryKey: ["customers", trimmed],
    queryFn: () => getJson<CustomerSummary[]>(`/api/customers?q=${encodeURIComponent(trimmed)}`),
    enabled: trimmed.length >= 2,
  });

  const searched = trimmed.length >= 2;

  return (
    <>
      <BrandHeader />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
        <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Clientes</h1>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="buscar-cliente" className="text-label-lg text-on-surface-variant">
            Buscar cliente
          </label>
          <input
            id="buscar-cliente"
            type="search"
            className={FIELD}
            placeholder="Nombre o teléfono"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <Link
          to="/customers/new"
          className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99]"
        >
          Nuevo cliente
        </Link>

        {!searched && <EmptyNotice icon="person_search" message="Escribí un nombre o teléfono para buscar" />}
        {searched && customers.data?.length === 0 && (
          <EmptyNotice icon="person_off" message="No se encontraron clientes" />
        )}

        <ul className="flex flex-col gap-2.5">
          {(customers.data ?? []).map((customer) => (
            <li key={customer.id}>
              <Link
                to={`/customers/${customer.id}`}
                className="flex min-h-11 flex-col justify-center gap-0.5 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5"
              >
                <span className="text-body-lg font-medium text-on-surface">{customer.name}</span>
                <span className="text-body-sm text-on-surface-variant">{formatPhone(customer.phone)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
