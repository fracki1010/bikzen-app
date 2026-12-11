import { useState } from "react";
import { apiFetch } from "../../lib/api";
import { parseMoneyToCents } from "./money";

export function SupplyForm() {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<"unit" | "cm">("unit");
  const [unitCost, setUnitCost] = useState("");
  const [stock, setStock] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaved(false);
    const unitCostCents = parseMoneyToCents(unitCost);
    const stockQuantity = Number(stock);

    if (name.trim() === "") return setError("Name is required.");
    if (unitCostCents === null) return setError("Unit cost must be a positive amount with up to two decimals.");
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0) return setError("Stock must be a whole number.");
    setError(null);

    const response = await apiFetch("/api/supplies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim(), unit, unitCostCents, stockQuantity }),
    });
    if (!response.ok) return setError("The supply could not be saved.");
    setSaved(true);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1">
        Name
        <input className="min-h-11 rounded border px-2" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Unit
        <select className="min-h-11 rounded border px-2" value={unit} onChange={(e) => setUnit(e.target.value as "unit" | "cm")}>
          <option value="unit">Unit</option>
          <option value="cm">Centimetre</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Unit cost
        <input className="min-h-11 rounded border px-2" inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Stock
        <input className="min-h-11 rounded border px-2" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {saved && <p className="text-sm text-green-700">Supply saved.</p>}

      <button type="submit" className="min-h-11 rounded bg-neutral-900 px-4 text-white">
        Save supply
      </button>
    </form>
  );
}
