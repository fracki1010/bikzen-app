import { useState } from "react";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";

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

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function CustomerPanel() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
              onClick={() => setSelectedId(customer.id)}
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
              <li key={bike.id} className="min-h-11 py-2">
                {bike.brand} {bike.model}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
