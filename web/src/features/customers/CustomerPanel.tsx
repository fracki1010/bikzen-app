import { useState } from "react";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";
import { formatCents } from "../catalog/money";
import { JobForm } from "./JobForm";

interface CustomerSummary {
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

export function CustomerPanel() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedBikeId, setSelectedBikeId] = useState<string | null>(null);
  const trimmed = query.trim();

  const customers = useQuery({
    queryKey: ["customers", trimmed],
    queryFn: () => getJson<CustomerSummary[]>(`/api/customers?q=${encodeURIComponent(trimmed)}`),
    enabled: trimmed.length >= 2,
  });

  const bikes = useQuery({
    queryKey: ["bikes", selectedId],
    queryFn: () => getJson<Bike[]>(`/api/customers/${selectedId}/bikes`),
    enabled: selectedId !== null,
  });

  const jobs = useQuery({
    queryKey: ["jobs", selectedBikeId],
    queryFn: () => getJson<Job[]>(`/api/bikes/${selectedBikeId}/jobs`),
    enabled: selectedBikeId !== null,
  });

  return (
    <section className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1">
        Search customer
        <input
          className="min-h-11 rounded border px-2"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name or phone"
        />
      </label>

      {customers.data && customers.data.length === 0 && trimmed.length >= 2 && <p>No customers found.</p>}

      <ul className="divide-y">
        {(customers.data ?? []).map((customer) => (
          <li key={customer.id}>
            <button
              type="button"
              className="flex min-h-11 w-full flex-col items-start justify-center text-left"
              onClick={() => {
                setSelectedId(customer.id);
                setSelectedBikeId(null);
              }}
            >
              <span className="font-medium">{customer.name}</span>
              <span className="text-sm text-neutral-600">{customer.phone}</span>
            </button>
          </li>
        ))}
      </ul>

      {selectedId && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">Bikes</h2>
          {bikes.data?.length === 0 && <p>No bikes yet.</p>}
          <ul className="divide-y">
            {(bikes.data ?? []).map((bike) => (
              <li key={bike.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center text-left"
                  onClick={() => setSelectedBikeId(bike.id)}
                >
                  {bike.brand} {bike.model}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {selectedBikeId && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">Job history</h2>
          {jobs.data?.length === 0 && <p>No jobs yet.</p>}
          <ul aria-label="Job history" className="divide-y">
            {(jobs.data ?? []).map((job) => (
              <li key={job.id} className="flex flex-col gap-1 py-2">
                <span className="font-medium">{job.date}</span>
                <span className="text-sm text-neutral-600">{job.lines.map((line) => line.name).join(", ")}</span>
                <span className="text-sm">Total {formatCents(job.totalSaleCents)}</span>
              </li>
            ))}
          </ul>
          <JobForm bikeId={selectedBikeId} />
        </div>
      )}
    </section>
  );
}
