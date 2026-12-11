import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { formatCents } from "../catalog/money";
import type { Role } from "../catalog/CatalogScreen";

interface JobDetailData {
  id: string;
  bikeId: string;
  date: string;
  notes: string | null;
  lines: { name: string; salePriceCents: number }[];
  totalSaleCents: number;
}

interface JobCosting {
  totalCostCents: number;
  totalProfitCents: number;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function JobDetail({ role }: { role: Role }) {
  const { jobId = "" } = useParams();

  const job = useQuery({
    queryKey: ["job", jobId],
    queryFn: () => getJson<JobDetailData>(`/api/jobs/${jobId}`),
  });

  // Costing is admin-only: staff never triggers this request.
  const costing = useQuery({
    queryKey: ["jobCosting", jobId],
    queryFn: () => getJson<JobCosting>(`/api/jobs/${jobId}/costing`),
    enabled: role === "admin",
  });

  if (job.isPending) return <p className="p-4">Loading job…</p>;
  if (job.isError) return <p className="p-4" role="alert">Could not load job.</p>;

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to={`/bikes/${job.data.bikeId}`} className="flex min-h-11 items-center text-neutral-600">
        ← Bike
      </Link>

      <h2 className="text-xl font-semibold">{job.data.date}</h2>

      <ul aria-label="Services" className="divide-y">
        {job.data.lines.map((line, index) => (
          <li key={index} className="flex min-h-11 items-center justify-between">
            <span>{line.name}</span>
            <span>{formatCents(line.salePriceCents)}</span>
          </li>
        ))}
      </ul>

      <p className="flex justify-between font-semibold">
        <span>Total</span>
        <span>{formatCents(job.data.totalSaleCents)}</span>
      </p>

      {job.data.notes && <p className="text-neutral-600">{job.data.notes}</p>}

      {role === "admin" && costing.data && (
        <dl className="grid grid-cols-2 gap-2 rounded bg-neutral-100 p-3 text-sm">
          <dt>Cost</dt>
          <dd>{formatCents(costing.data.totalCostCents)}</dd>
          <dt>Profit</dt>
          <dd>{formatCents(costing.data.totalProfitCents)}</dd>
        </dl>
      )}
    </section>
  );
}
