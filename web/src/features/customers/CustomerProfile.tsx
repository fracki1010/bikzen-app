import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";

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

  if (customer.isPending) return <p className="p-4">Loading customer…</p>;
  if (customer.isError) return <p className="p-4" role="alert">Could not load customer.</p>;

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to="/customers" className="flex min-h-11 items-center text-neutral-600">
        ← Customers
      </Link>

      <div>
        <h2 className="text-xl font-semibold">{customer.data.name}</h2>
        <p className="text-neutral-600">{customer.data.phone}</p>
        <Link to={`/customers/${customerId}/edit`} className="flex min-h-11 items-center text-teal-800">
          Edit customer
        </Link>
      </div>

      <Link
        to={`/customers/${customerId}/bikes/new`}
        className="flex min-h-11 items-center justify-center rounded border border-teal-700 text-teal-800"
      >
        Add bike
      </Link>

      <div>
        <h3 className="mb-2 text-lg font-semibold">Bikes</h3>
        {bikes.data?.length === 0 && <p>No bikes yet.</p>}
        <ul className="divide-y">
          {(bikes.data ?? []).map((bike) => (
            <li key={bike.id}>
              <Link to={`/bikes/${bike.id}`} className="flex min-h-11 items-center justify-between">
                <span>
                  {bike.brand} {bike.model}
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
