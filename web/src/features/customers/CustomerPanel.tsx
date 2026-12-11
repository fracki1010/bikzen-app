import { useState } from "react";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";

interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  active: boolean;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function CustomerPanel() {
  const [query, setQuery] = useState("");
  const trimmed = query.trim();

  const customers = useQuery({
    queryKey: ["customers", trimmed],
    queryFn: () => getJson<CustomerSummary[]>(`/api/customers?q=${encodeURIComponent(trimmed)}`),
    enabled: trimmed.length >= 2,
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

      <Link to="/customers/new" className="flex min-h-11 items-center justify-center rounded border border-teal-700 text-teal-800">
        New customer
      </Link>

      {customers.data && customers.data.length === 0 && trimmed.length >= 2 && <p>No customers found.</p>}

      <ul className="divide-y">
        {(customers.data ?? []).map((customer) => (
          <li key={customer.id}>
            <Link
              to={`/customers/${customer.id}`}
              className="flex min-h-11 w-full flex-col items-start justify-center text-left"
            >
              <span className="font-medium">{customer.name}</span>
              <span className="text-sm text-neutral-600">{customer.phone}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
