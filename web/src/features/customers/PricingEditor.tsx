import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { FieldError } from "../../components/FieldError";

interface QuickLine {
  name: string;
  salePriceCents: number;
  costCents: number;
}

interface Pricing {
  customLines: QuickLine[];
  adjustmentCents: number;
  adjustmentReason: string | null;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// Admin only: edits the quick lines and the discount or surcharge of a registered job.
// Services and their stock stay as they were registered.
export function PricingEditor({ jobId }: { jobId: string }) {
  const queryClient = useQueryClient();
  const pricing = useQuery({
    queryKey: ["jobPricing", jobId],
    queryFn: () => apiJson<Pricing>(`/api/jobs/${jobId}/pricing`),
  });

  const [lines, setLines] = useState<QuickLine[] | null>(null);
  const [adjustment, setAdjustment] = useState<{ kind: "discount" | "surcharge"; amount: string; reason: string } | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (pricing.isPending) return null;
  if (pricing.isError || !pricing.data) return <FieldError id="pricing-error" message="No se pudo cargar el precio." />;

  const currentLines = lines ?? pricing.data.customLines;
  const current =
    adjustment ?? {
      kind: pricing.data.adjustmentCents < 0 ? ("discount" as const) : ("surcharge" as const),
      amount: pricing.data.adjustmentCents === 0 ? "" : (Math.abs(pricing.data.adjustmentCents) / 100).toFixed(2).replace(".", ","),
      reason: pricing.data.adjustmentReason ?? "",
    };

  function addLine() {
    const salePriceCents = parseMoneyToCents(price);
    const costCents = cost.trim() === "" ? 0 : parseMoneyToCents(cost);
    if (name.trim() === "" || salePriceCents === null || costCents === null) {
      setError("El servicio rápido necesita nombre y precio; el costo es opcional.");
      return;
    }
    setError(null);
    setLines([...currentLines, { name: name.trim(), salePriceCents, costCents }]);
    setName("");
    setPrice("");
    setCost("");
  }

  async function save() {
    let adjustmentCents = 0;
    if (current.amount.trim() !== "") {
      const amount = parseMoneyToCents(current.amount);
      if (amount === null || amount <= 0) {
        setError("El descuento o recargo debe ser un monto mayor que cero.");
        return;
      }
      adjustmentCents = current.kind === "discount" ? -amount : amount;
    }
    setError(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/jobs/${jobId}/pricing`, {
        method: "PATCH",
        body: JSON.stringify({
          customLines: currentLines,
          adjustmentCents,
          adjustmentReason: current.reason.trim() || null,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo guardar el precio.");
      }
      setLines(null);
      setAdjustment(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["jobPricing", jobId] }),
        queryClient.invalidateQueries({ queryKey: ["job", jobId] }),
        queryClient.invalidateQueries({ queryKey: ["jobCosting", jobId] }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el precio.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Precio del trabajo" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
      <h2 className="text-headline-sm font-semibold text-on-surface">Precio del trabajo</h2>

      {currentLines.length > 0 && (
        <ul aria-label="Servicios rápidos del trabajo" className="flex flex-col gap-1.5">
          {currentLines.map((line, index) => (
            <li key={index} className="flex items-center justify-between gap-3 text-body-md text-on-surface">
              <span>
                {line.name} · {formatMoney(line.salePriceCents)} · costo {formatMoney(line.costCents)}
              </span>
              <button
                type="button"
                onClick={() => setLines(currentLines.filter((_, i) => i !== index))}
                className="min-h-11 text-label-lg text-error"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input aria-label="Nombre del servicio rápido" placeholder="Nombre" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="Precio del servicio rápido" inputMode="decimal" placeholder="Precio" className={FIELD} value={price} onChange={(e) => setPrice(e.target.value)} />
        <input aria-label="Costo del servicio rápido" inputMode="decimal" placeholder="Costo (opcional)" className={FIELD} value={cost} onChange={(e) => setCost(e.target.value)} />
      </div>
      <button type="button" onClick={addLine} className="min-h-11 self-start rounded-xl px-4 text-label-lg text-primary">
        Agregar servicio rápido
      </button>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <select
          aria-label="Tipo de ajuste"
          className={FIELD}
          value={current.kind}
          onChange={(e) => setAdjustment({ ...current, kind: e.target.value as "discount" | "surcharge" })}
        >
          <option value="discount">Descuento</option>
          <option value="surcharge">Recargo</option>
        </select>
        <input
          aria-label="Monto del ajuste"
          inputMode="decimal"
          placeholder="Monto"
          className={FIELD}
          value={current.amount}
          onChange={(e) => setAdjustment({ ...current, amount: e.target.value })}
        />
        <input
          aria-label="Motivo del ajuste"
          placeholder="Motivo (opcional)"
          className={FIELD}
          value={current.reason}
          onChange={(e) => setAdjustment({ ...current, reason: e.target.value })}
        />
      </div>

      <FieldError id="pricing-error" message={error ?? undefined} />
      <button
        type="button"
        disabled={saving}
        onClick={() => void save()}
        className="min-h-11 rounded-xl bg-primary-container px-4 text-label-lg text-on-primary-container disabled:opacity-50"
      >
        Guardar precio
      </button>
    </section>
  );
}
