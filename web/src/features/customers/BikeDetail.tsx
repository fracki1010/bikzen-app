import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { formatCents } from "../catalog/money";

interface BikeDetailData {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
  customerId: string;
  customerName: string | null;
}

interface Job {
  id: string;
  date: string;
  lines: { name: string; salePriceCents: number }[];
  totalSaleCents: number;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function BikeDetail() {
  const { bikeId = "" } = useParams();

  const bike = useQuery({
    queryKey: ["bike", bikeId],
    queryFn: () => getJson<BikeDetailData>(`/api/bikes/${bikeId}`),
  });

  const jobs = useQuery({
    queryKey: ["jobs", bikeId],
    queryFn: () => getJson<Job[]>(`/api/bikes/${bikeId}/jobs`),
  });

  if (bike.isPending) return <p className="p-4">Loading bike…</p>;
  if (bike.isError) return <p className="p-4" role="alert">Could not load bike.</p>;

  const { brand, model, identifier, customerId, customerName } = bike.data;

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to={`/customers/${customerId}`} className="flex min-h-11 items-center text-neutral-600">
        ← Owner
      </Link>

      <div>
        <h2 className="text-xl font-semibold">
          {brand} {model}
        </h2>
        {identifier && <p className="text-neutral-600">{identifier}</p>}
        {customerName && (
          <Link to={`/customers/${customerId}`} className="flex min-h-11 items-center">
            Owner: {customerName}
          </Link>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-lg font-semibold">Job history</h3>
        {jobs.data?.length === 0 && <p>No jobs yet.</p>}
        <ul aria-label="Job history" className="divide-y">
          {(jobs.data ?? []).map((job) => (
            <li key={job.id}>
              <Link to={`/jobs/${job.id}`} className="flex min-h-11 flex-col justify-center py-2">
                <span className="font-medium">{job.date}</span>
                <span className="text-sm text-neutral-600">{job.lines.map((line) => line.name).join(", ")}</span>
                <span className="text-sm">Total {formatCents(job.totalSaleCents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <Link to={`/bikes/${bikeId}/edit`} className="flex min-h-11 items-center text-teal-800">
        Edit bike
      </Link>

      <Link
        to={`/bikes/${bikeId}/jobs/new`}
        className="flex min-h-11 items-center justify-center rounded bg-neutral-900 px-4 text-white"
      >
        Register job
      </Link>
    </section>
  );
}
