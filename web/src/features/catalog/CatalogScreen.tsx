import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";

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

// Money is stored as integer cents; display only converts it.
const formatCents = (cents: number) => (cents / 100).toFixed(2);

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

  if (services.isPending) return <p className="p-4">Loading services…</p>;
  if (services.isError) return <p className="p-4" role="alert">Could not load services.</p>;

  return (
    <section className="p-4">
      <h1 className="mb-4 text-xl font-semibold">Services</h1>
      <ul className="divide-y">
        {services.data.map((service, index) => {
          const costing = role === "admin" ? costings[index]?.data : undefined;
          return (
            <li key={service.id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2">
              <Link to={`/services/${service.id}`} className="font-medium">
                {service.name}
              </Link>
              <span>{formatCents(service.salePriceCents)}</span>
              {role === "admin" && costing && (
                <dl className="flex w-full gap-4 text-sm text-neutral-600">
                  <div>
                    <dt className="inline">Cost </dt>
                    <dd className="inline">{formatCents(costing.costCents)}</dd>
                  </div>
                  <div>
                    <dt className="inline">Profit </dt>
                    <dd className="inline">{formatCents(costing.profitCents)}</dd>
                  </div>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
