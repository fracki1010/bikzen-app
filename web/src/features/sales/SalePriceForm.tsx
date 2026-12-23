import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiRequestError } from "../../lib/api";
import { parseMoneyToCents } from "../catalog/money";
import { UNITS, type SupplyUnit } from "../../lib/units";
import { FieldError } from "../../components/FieldError";

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const BUTTON =
  "min-h-11 rounded-xl px-4 text-label-lg font-semibold transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

// Sets or clears the sale price of a supply. Clearing it takes the supply off the counter.
export function SalePriceForm({
  supplyId,
  unit,
  salePriceCents,
  onSaved,
}: {
  supplyId: string;
  unit: SupplyUnit;
  salePriceCents: number | null;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [price, setPrice] = useState(salePriceCents === null ? "" : (salePriceCents / 100).toFixed(2).replace(".", ","));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(next: number | null) {
    setError(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/supplies/${supplyId}`, {
        method: "PATCH",
        body: JSON.stringify({ salePriceCents: next }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo guardar el precio.");
      }
      await queryClient.invalidateQueries({ queryKey: ["supply", supplyId] });
      await queryClient.invalidateQueries({ queryKey: ["supplies"] });
      onSaved(next === null ? "Insumo quitado del puesto." : "Precio de venta guardado.");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo guardar el precio.");
    } finally {
      setSaving(false);
    }
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cents = parseMoneyToCents(price);
    if (cents === null) {
      setError("Ingresá un precio válido, por ejemplo 4,50.");
      return;
    }
    void save(cents);
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Precio de venta" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
      <h2 className="text-headline-sm font-semibold text-on-surface">Precio de venta</h2>
      <p className="text-body-sm text-on-surface-variant">
        {salePriceCents === null ? "No se vende en el puesto." : `Se vende en el puesto a este precio por ${UNITS[unit].one}.`}
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="insumo-precio-venta" className="text-label-lg text-on-surface">
          Precio de venta por {UNITS[unit].one}
        </label>
        <input
          id="insumo-precio-venta"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Ej: 4,50"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "insumo-precio-venta-error" : undefined}
          className={FIELD}
        />
        <FieldError id="insumo-precio-venta-error" message={error ?? undefined} />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {salePriceCents !== null && (
          <button type="button" disabled={saving} onClick={() => void save(null)} className={`${BUTTON} text-on-surface-variant hover:bg-surface-container`}>
            Quitar del puesto
          </button>
        )}
        <button type="submit" disabled={saving} className={`${BUTTON} bg-primary-container text-on-primary-container`}>
          Guardar precio
        </button>
      </div>
    </form>
  );
}
