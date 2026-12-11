import { useState } from "react";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";
import { parseMoneyToCents } from "../catalog/money";

interface SupplyStock {
  id: string;
  name: string;
  unit: "unit" | "cm";
  unitCostCents: number;
  stockQuantity: number;
}

const REASONS = [
  { value: "count", label: "Stock count" },
  { value: "breakage", label: "Breakage" },
  { value: "expiry", label: "Expired" },
  { value: "other", label: "Other" },
] as const;

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

async function postJson(path: string, body: unknown): Promise<boolean> {
  const response = await apiFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.ok;
}

export function StockPanel() {
  const supplies = useQuery({
    queryKey: ["supplies"],
    queryFn: () => getJson<SupplyStock[]>("/api/supplies"),
  });

  const [supplyId, setSupplyId] = useState("");
  const [purchaseQty, setPurchaseQty] = useState("");
  const [totalPaid, setTotalPaid] = useState("");
  const [adjustmentQty, setAdjustmentQty] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const selectedId = supplyId || supplies.data?.[0]?.id || "";

  async function onPurchase(event: React.FormEvent) {
    event.preventDefault();
    const quantity = Number(purchaseQty);
    const totalCostCents = parseMoneyToCents(totalPaid);
    if (!Number.isInteger(quantity) || quantity <= 0) return setError("Quantity must be a positive whole number.");
    if (totalCostCents === null) return setError("Total paid must be an amount with up to two decimals.");
    setError(null);
    const ok = await postJson(`/api/supplies/${selectedId}/purchases`, { quantity, totalCostCents });
    if (!ok) return setError("The purchase could not be recorded.");
    setMessage("Purchase recorded.");
    void supplies.refetch();
  }

  async function onAdjustment(event: React.FormEvent) {
    event.preventDefault();
    const quantity = Number(adjustmentQty);
    if (!Number.isInteger(quantity) || quantity === 0) return setError("Adjustment must be a non-zero whole number.");
    if (reason === "") return setError("Choose a reason for the adjustment.");
    setError(null);
    const ok = await postJson(`/api/supplies/${selectedId}/adjustments`, { quantity, reason });
    if (!ok) return setError("The adjustment could not be recorded.");
    setMessage("Adjustment recorded.");
    void supplies.refetch();
  }

  if (supplies.isPending) return <p className="p-4">Loading stock…</p>;
  if (supplies.isError) return <p className="p-4" role="alert">Could not load stock.</p>;

  return (
    <section className="flex flex-col gap-6 p-4">
      <h1 className="text-xl font-semibold">Stock</h1>
      <ul className="divide-y">
        {supplies.data.map((supply) => (
          <li key={supply.id} className="flex min-h-11 items-center justify-between py-2">
            <span>{supply.name}</span>
            <span className="font-medium">{supply.stockQuantity}</span>
          </li>
        ))}
      </ul>

      <label className="flex flex-col gap-1">
        Supply
        <select className="min-h-11 rounded border px-2" value={selectedId} onChange={(e) => setSupplyId(e.target.value)}>
          {supplies.data.map((supply) => (
            <option key={supply.id} value={supply.id}>
              {supply.name}
            </option>
          ))}
        </select>
      </label>

      <form onSubmit={onPurchase} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Purchased quantity
          <input className="min-h-11 rounded border px-2" inputMode="numeric" value={purchaseQty} onChange={(e) => setPurchaseQty(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Total paid
          <input className="min-h-11 rounded border px-2" inputMode="decimal" value={totalPaid} onChange={(e) => setTotalPaid(e.target.value)} />
        </label>
        <button type="submit" className="min-h-11 rounded bg-neutral-900 px-4 text-white">
          Record purchase
        </button>
      </form>

      <form onSubmit={onAdjustment} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Adjustment quantity
          <input className="min-h-11 rounded border px-2" inputMode="numeric" value={adjustmentQty} onChange={(e) => setAdjustmentQty(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Reason
          <select className="min-h-11 rounded border px-2" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason</option>
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded bg-neutral-900 px-4 text-white">
          Record adjustment
        </button>
      </form>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p className="text-sm text-green-700">{message}</p>}
    </section>
  );
}
