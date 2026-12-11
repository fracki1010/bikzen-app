import { useMemo, useState } from "react";
import { apiFetch } from "../../lib/api";
import { costCents, profitCents, salePriceCents } from "@bikzen/shared";
import { formatCents, parseMoneyToCents } from "./money";

export interface SupplyOption {
  id: string;
  name: string;
  unit: "unit" | "cm";
  unitCostCents: number;
}

export function ServiceForm({ supplies }: { supplies: SupplyOption[] }) {
  const [name, setName] = useState("");
  const [labor, setLabor] = useState("");
  const [supplyId, setSupplyId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [margin, setMargin] = useState("10");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const preview = useMemo(() => {
    const laborCents = parseMoneyToCents(labor);
    const marginPercent = Number(margin);
    const supply = supplies.find((s) => s.id === supplyId);
    const qty = Number(quantity);
    if (laborCents === null || !Number.isInteger(marginPercent) || marginPercent < 0) return null;
    const lines = supply && Number.isInteger(qty) && qty > 0 ? [{ unitCostCents: supply.unitCostCents, quantity: qty }] : [];
    const cost = costCents(laborCents, lines);
    const sale = salePriceCents(cost, marginPercent, null);
    return { sale, profit: profitCents(sale, cost) };
  }, [labor, margin, supplyId, quantity, supplies]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaved(false);
    const laborCents = parseMoneyToCents(labor);
    const qty = Number(quantity);
    const marginPercent = Number(margin);

    if (name.trim() === "") return setError("Name is required.");
    if (laborCents === null) return setError("Labor must be a positive amount with up to two decimals.");
    if (!Number.isInteger(marginPercent) || marginPercent < 0) return setError("Margin must be a whole number.");
    if (supplyId !== "" && (!Number.isInteger(qty) || qty <= 0)) return setError("Quantity must be a positive whole number.");
    setError(null);

    const recipe = supplyId === "" ? [] : [{ supplyId, quantity: qty }];
    const response = await apiFetch("/api/services", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim(), laborCents, marginPercent, priceOverrideCents: null, recipe }),
    });
    if (!response.ok) return setError("The service could not be saved.");
    setSaved(true);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1">
        Name
        <input className="min-h-11 rounded border px-2" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Labor
        <input className="min-h-11 rounded border px-2" inputMode="decimal" value={labor} onChange={(e) => setLabor(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Supply
        <select className="min-h-11 rounded border px-2" value={supplyId} onChange={(e) => setSupplyId(e.target.value)}>
          <option value="">None</option>
          {supplies.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Quantity
        <input className="min-h-11 rounded border px-2" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Margin %
        <input className="min-h-11 rounded border px-2" inputMode="numeric" value={margin} onChange={(e) => setMargin(e.target.value)} />
      </label>

      {preview && (
        <div className="text-sm text-neutral-700">
          <p>Sale price {formatCents(preview.sale)}</p>
          <p>Profit {formatCents(preview.profit)}</p>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {saved && <p className="text-sm text-green-700">Service saved.</p>}

      <button type="submit" className="min-h-11 rounded bg-neutral-900 px-4 text-white">
        Save service
      </button>
    </form>
  );
}
