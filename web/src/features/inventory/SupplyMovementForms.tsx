import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { apiJson, ApiRequestError } from "../../lib/api";
import { parseMoneyToCents } from "../catalog/money";

type AdjustmentReason = "count" | "breakage" | "expiry" | "other";

const REASONS: { value: AdjustmentReason; label: string }[] = [
  { value: "count", label: "Count" },
  { value: "breakage", label: "Breakage" },
  { value: "expiry", label: "Expiry" },
  { value: "other", label: "Other" },
];

// Shared shell for the two movement screens: back link, error line, submit button.
function MovementShell({
  title,
  backTo,
  submitLabel,
  children,
  error,
  saving,
  onSubmit,
}: {
  title: string;
  backTo: string;
  submitLabel: string;
  children: React.ReactNode;
  error: string | null;
  saving: boolean;
  onSubmit: (event: React.FormEvent) => void;
}) {
  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to={backTo} className="flex min-h-11 items-center text-neutral-600">
        ← Stock
      </Link>
      <h2 className="text-xl font-semibold">{title}</h2>

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {children}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded bg-neutral-900 px-4 text-white disabled:opacity-50"
        >
          {submitLabel}
        </button>
      </form>
    </section>
  );
}

export function PurchasePage() {
  const { supplyId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [totalPaid, setTotalPaid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const count = Number(quantity);
    const totalCostCents = parseMoneyToCents(totalPaid);
    if (!Number.isInteger(count) || count <= 0) return setError("Quantity must be a whole number greater than zero.");
    if (totalCostCents === null) return setError("Total paid must be an amount with up to two decimals.");
    setError(null);
    setSaving(true);
    try {
      await apiJson(`/api/supplies/${supplyId}/purchases`, {
        method: "POST",
        body: JSON.stringify({ quantity: count, totalCostCents }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["supply", supplyId] }),
        queryClient.invalidateQueries({ queryKey: ["supplyMovements", supplyId] }),
      ]);
      navigate(`/stock/${supplyId}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "The purchase could not be saved.");
      setSaving(false);
    }
  }

  return (
    <MovementShell
      title="Add purchase"
      backTo={`/stock/${supplyId}`}
      submitLabel="Save purchase"
      error={error}
      saving={saving}
      onSubmit={onSubmit}
    >
      <label className="flex flex-col gap-1">
        Quantity
        <input
          className="min-h-11 rounded border px-2"
          inputMode="numeric"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1">
        Total paid
        <input
          className="min-h-11 rounded border px-2"
          inputMode="decimal"
          value={totalPaid}
          onChange={(e) => setTotalPaid(e.target.value)}
        />
      </label>
    </MovementShell>
  );
}

export function AdjustPage() {
  const { supplyId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<AdjustmentReason | "">("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const delta = Number(quantity);
    if (!Number.isInteger(delta) || delta === 0) return setError("Quantity must be a whole number, not zero. Use - to subtract.");
    if (reason === "") return setError("Reason is required.");
    setError(null);
    setSaving(true);
    try {
      await apiJson(`/api/supplies/${supplyId}/adjustments`, {
        method: "POST",
        body: JSON.stringify({ quantity: delta, reason }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["supply", supplyId] }),
        queryClient.invalidateQueries({ queryKey: ["supplyMovements", supplyId] }),
      ]);
      navigate(`/stock/${supplyId}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "The adjustment could not be saved.");
      setSaving(false);
    }
  }

  return (
    <MovementShell
      title="Adjust stock"
      backTo={`/stock/${supplyId}`}
      submitLabel="Save adjustment"
      error={error}
      saving={saving}
      onSubmit={onSubmit}
    >
      <label className="flex flex-col gap-1">
        Quantity
        <input
          className="min-h-11 rounded border px-2"
          inputMode="numeric"
          placeholder="Use - to subtract"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1">
        Reason
        <select
          className="min-h-11 rounded border px-2"
          value={reason}
          onChange={(e) => setReason(e.target.value as AdjustmentReason | "")}
        >
          <option value="">Choose a reason</option>
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
    </MovementShell>
  );
}
