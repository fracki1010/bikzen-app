import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { formatCents } from "./money";
import type { Role } from "./CatalogScreen";

interface ServiceDetailData {
  id: string;
  name: string;
  salePriceCents: number;
  active: boolean;
  costCents?: number | null;
  profitCents?: number | null;
  marginPercent?: number | null;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// The API only sends cost fields to admins, so staff never render them.
export function ServiceDetail({ role }: { role: Role }) {
  const { serviceId = "" } = useParams();

  const service = useQuery({
    queryKey: ["service", serviceId],
    queryFn: () => getJson<ServiceDetailData>(`/api/services/${serviceId}`),
  });

  if (service.isPending) return <p className="p-4">Loading service…</p>;
  if (service.isError) return <p className="p-4" role="alert">Could not load service.</p>;

  const { name, salePriceCents, costCents, profitCents, marginPercent } = service.data;

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to="/catalog" className="flex min-h-11 items-center text-neutral-600">
        ← Services
      </Link>

      <h2 className="text-xl font-semibold">{name}</h2>

      <p className="flex justify-between rounded bg-neutral-100 p-3 text-lg font-semibold">
        <span>Price</span>
        <span>{formatCents(salePriceCents)}</span>
      </p>

      {role === "admin" && costCents != null && profitCents != null && marginPercent != null && (
        <dl className="grid grid-cols-2 gap-2 rounded border p-3 text-sm">
          <dt>Cost</dt>
          <dd>{formatCents(costCents)}</dd>
          <dt>Profit</dt>
          <dd>{formatCents(profitCents)}</dd>
          <dt>Margin</dt>
          <dd>{marginPercent}%</dd>
        </dl>
      )}
    </section>
  );
}
