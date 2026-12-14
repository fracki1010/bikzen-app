import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { formatPhone } from "./phone";

interface CustomerDetail {
  id: string;
  name: string;
  phone: string;
  active: boolean;
}

interface Bike {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function CustomerProfile() {
  const { customerId = "" } = useParams();

  const customer = useQuery({
    queryKey: ["customer", customerId],
    queryFn: () => getJson<CustomerDetail>(`/api/customers/${customerId}`),
  });

  const bikes = useQuery({
    queryKey: ["customerBikes", customerId],
    queryFn: () => getJson<Bike[]>(`/api/customers/${customerId}/bikes`),
  });

  if (customer.isPending) return <p className="p-4">Cargando cliente…</p>;
  if (customer.isError)
    return (
      <p className="p-4 text-error" role="alert">
        No se pudo cargar el cliente.
      </p>
    );

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
        <Link
          to="/customers"
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
            arrow_back
          </span>
          <span className="text-headline-sm font-bold tracking-tight">Clientes</span>
        </Link>
      </header>

      <div className="flex flex-col gap-5 px-4 pt-4 pb-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-1 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <h1 className="text-headline-lg font-semibold text-on-surface">{customer.data.name}</h1>
          <p className="text-body-lg text-on-surface-variant">{formatPhone(customer.data.phone)}</p>
          <Link
            to={`/customers/${customerId}/edit`}
            className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-primary text-label-lg font-semibold text-primary"
          >
            Editar cliente
          </Link>
        </section>

        <Link
          to={`/customers/${customerId}/bikes/new`}
          className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99]"
        >
          Agregar bicicleta
        </Link>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-headline-sm font-semibold text-on-surface">Bicicletas</h2>
          {bikes.data?.length === 0 && <p className="text-body-md text-on-surface-variant">Todavía no hay bicicletas.</p>}
          <ul className="flex flex-col gap-2.5">
            {(bikes.data ?? []).map((bike) => (
              <li key={bike.id}>
                <Link
                  to={`/bikes/${bike.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5"
                >
                  <span className="text-body-lg font-medium text-on-surface">
                    {bike.brand} {bike.model}
                  </span>
                  <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
                    chevron_right
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
