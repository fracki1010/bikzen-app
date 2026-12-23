import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";
import { BrandHeader } from "../../components/BrandHeader";
import { Drawer } from "../../components/Drawer";
import { LoadingState } from "../../components/LoadingState";
import { formatPhone } from "./phone";
import { NewCustomerDrawerForm } from "./CustomerForms";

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

// Every customer loads at once; the search field only filters what is already on screen.
export function CustomerPanel() {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  // The customer open in the file beside the list (desktop), if any.
  const { customerId } = useParams();

  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => getJson<CustomerSummary[]>("/api/customers"),
  });

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return (customers.data ?? []).filter(
      (customer) =>
        term === "" ||
        customer.name.toLowerCase().includes(term) ||
        (digits.length >= 3 && customer.phone.includes(digits)),
    );
  }, [customers.data, query]);

  return (
    <>
      <BrandHeader />
      <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Clientes</h1>

          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99] lg:px-6"
          >
            Nuevo cliente
          </button>
        </div>

        <Drawer open={creating} title="Nuevo cliente" onClose={() => setCreating(false)}>
          {creating && (
            <NewCustomerDrawerForm
              onDone={(id) => {
                setCreating(false);
                navigate(`/customers/${id}`);
              }}
            />
          )}
        </Drawer>

        {customers.isPending && <LoadingState rows={4} />}
        {customers.isError && (
          <p className="text-error" role="alert">
            No se pudieron cargar los clientes.
          </p>
        )}

        {customers.isSuccess && (
          <>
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

            {customers.data.length === 0 && (
              <EmptyNotice icon="group" message="Todavía no hay clientes cargados" />
            )}
            {customers.data.length > 0 && visible.length === 0 && (
              <EmptyNotice icon="person_off" message="No se encontraron clientes" />
            )}

            <ul className="flex flex-col gap-2.5">
              {visible.map((customer) => (
                <li key={customer.id}>
                  <Link
                    to={`/customers/${customer.id}`}
                    aria-current={customer.id === customerId ? "true" : undefined}
                    className={`flex min-h-11 flex-col justify-center gap-0.5 rounded-xl border px-4 py-3.5 ${
                      customer.id === customerId
                        ? "border-primary bg-primary-container/40"
                        : "border-outline-variant/40 bg-surface-container-lowest"
                    }`}
                  >
                    <span className="text-body-lg font-medium text-on-surface">{customer.name}</span>
                    <span className="text-body-sm text-on-surface-variant">{formatPhone(customer.phone)}</span>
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
