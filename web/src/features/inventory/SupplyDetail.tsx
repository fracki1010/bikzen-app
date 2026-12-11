import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";

interface SupplyDetailData {
  id: string;
  name: string;
  unit: "unit" | "cm";
  stockQuantity: number;
  unitCostCents: number;
}

interface Movement {
  id: string;
  type: "purchase" | "consumption" | "adjustment";
  quantity: number;
  createdAt: string;
}

const TYPE_LABELS: Record<Movement["type"], string> = {
  purchase: "Purchase",
  consumption: "Consumption",
  adjustment: "Adjustment",
};

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

function stockLabel(quantity: number, unit: "unit" | "cm"): string {
  if (unit === "cm") return `${quantity} cm`;
  return `${quantity} ${quantity === 1 ? "unit" : "units"}`;
}

// Admin-only: the route guard in App keeps staff away from this screen.
export function SupplyDetail() {
  const { supplyId = "" } = useParams();

  const supply = useQuery({
    queryKey: ["supply", supplyId],
    queryFn: () => getJson<SupplyDetailData>(`/api/supplies/${supplyId}`),
  });

  const movements = useQuery({
    queryKey: ["supplyMovements", supplyId],
    queryFn: () => getJson<Movement[]>(`/api/supplies/${supplyId}/movements`),
  });

  if (supply.isPending) return <p className="p-4">Loading supply…</p>;
  if (supply.isError) return <p className="p-4" role="alert">Could not load supply.</p>;

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to="/stock" className="flex min-h-11 items-center text-neutral-600">
        ← Stock
      </Link>

      <h2 className="text-xl font-semibold">{supply.data.name}</h2>
      <p className="text-2xl font-semibold">
        <span>{stockLabel(supply.data.stockQuantity, supply.data.unit)}</span>
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Link
          to={`/stock/${supplyId}/purchase`}
          className="flex min-h-11 items-center justify-center rounded border border-teal-700 text-teal-800"
        >
          Add purchase
        </Link>
        <Link
          to={`/stock/${supplyId}/adjust`}
          className="flex min-h-11 items-center justify-center rounded border border-teal-700 text-teal-800"
        >
          Adjust stock
        </Link>
      </div>

      <div>
        <h3 className="mb-2 text-lg font-semibold">Movements</h3>
        {movements.data?.length === 0 && <p>No movements yet.</p>}
        <ul aria-label="Movements" className="divide-y">
          {(movements.data ?? []).map((movement) => (
            <li key={movement.id} className="flex min-h-11 items-center justify-between py-2">
              <span>
                <span className="block font-medium">{TYPE_LABELS[movement.type]}</span>
                <span className="text-sm text-neutral-600">{new Date(movement.createdAt).toLocaleDateString()}</span>
              </span>
              <span className={movement.quantity < 0 ? "text-red-700" : "text-green-700"}>
                {movement.quantity > 0 ? `+${movement.quantity}` : movement.quantity}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
