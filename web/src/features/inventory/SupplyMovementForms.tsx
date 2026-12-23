import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiJson, ApiRequestError } from "../../lib/api";
import { parseMoneyToCents } from "../catalog/money";
import { FieldError } from "../../components/FieldError";
import { UNITS, type SupplyUnit } from "../../lib/units";
import { parseQuantity } from "../../lib/quantity";

type AdjustmentReason = "count" | "breakage" | "expiry" | "other";

const REASONS: { value: AdjustmentReason; label: string }[] = [
  { value: "count", label: "Conteo de stock" },
  { value: "breakage", label: "Rotura" },
  { value: "expiry", label: "Vencido" },
  { value: "other", label: "Otro" },
];

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const SUBMIT =
  "flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-white shadow-card transition-all duration-150 hover:bg-primary hover:text-on-primary active:scale-[0.98] disabled:opacity-50";

// Both forms live inside the supply detail drawer. On success they refresh the supply and call onSaved with a confirmation message.
export function PurchaseForm({
  supplyId,
  unit = "unit",
  onSaved,
}: {
  supplyId: string;
  unit?: SupplyUnit;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [totalPaid, setTotalPaid] = useState("");
  const [supplier, setSupplier] = useState("");
  const [paidFromCash, setPaidFromCash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const count = parseQuantity(quantity);
    const totalCostCents = parseMoneyToCents(totalPaid);
    if (count === null || count <= 0) return setError("La cantidad debe ser un número mayor que cero, con hasta tres decimales.");
    if (totalCostCents === null) return setError("El total pagado debe tener hasta dos decimales.");
    setError(null);
    setSaving(true);
    try {
      await apiJson(`/api/supplies/${supplyId}/purchases`, {
        method: "POST",
        body: JSON.stringify({ quantity: count, totalCostCents, supplier: supplier.trim() || null, paidFromCash }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["supply", supplyId] }),
        queryClient.invalidateQueries({ queryKey: ["supplyMovements", supplyId] }),
        queryClient.invalidateQueries({ queryKey: ["supplies"] }),
        queryClient.invalidateQueries({ queryKey: ["cashCurrent"] }),
      ]);
      onSaved("Compra registrada");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar la compra.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="compra-cantidad" className="text-label-lg text-on-surface">
          Cantidad comprada{unit !== "unit" && ` (en ${UNITS[unit].many})`}
        </label>
        <input
          id="compra-cantidad"
          className={FIELD}
          inputMode="decimal"
          placeholder="10"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="compra-total" className="text-label-lg text-on-surface">
          Total pagado
        </label>
        <div className="relative flex items-center">
          <span className="pointer-events-none absolute left-3.5 text-body-lg text-on-surface-variant">$</span>
          <input
            id="compra-total"
            className={`${FIELD} pl-8`}
            inputMode="decimal"
            placeholder="0,00"
            value={totalPaid}
            onChange={(e) => setTotalPaid(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="compra-proveedor" className="text-label-lg text-on-surface">
          Proveedor (opcional)
        </label>
        <input
          id="compra-proveedor"
          className={FIELD}
          maxLength={120}
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
        />
      </div>
      <label className="flex min-h-11 items-center gap-3 text-body-lg text-on-surface">
        <input
          type="checkbox"
          checked={paidFromCash}
          onChange={(e) => setPaidFromCash(e.target.checked)}
          className="h-5 w-5 accent-primary"
        />
        Pagado desde la caja
      </label>
      <FieldError id="compra-error" message={error ?? undefined} />
      <button type="submit" disabled={saving} className={SUBMIT}>
        Guardar compra
      </button>
    </form>
  );
}

export function AdjustForm({
  supplyId,
  unit = "unit",
  onSaved,
}: {
  supplyId: string;
  unit?: SupplyUnit;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<AdjustmentReason | "">("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const delta = parseQuantity(quantity);
    if (delta === null || delta === 0) return setError("La cantidad debe ser un número distinto de cero, con hasta tres decimales.");
    if (reason === "") return setError("Elegí un motivo para el ajuste.");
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
        queryClient.invalidateQueries({ queryKey: ["supplies"] }),
      ]);
      onSaved("Ajuste registrado");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar el ajuste.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ajuste-cantidad" className="text-label-lg text-on-surface">
          Cantidad del ajuste{unit !== "unit" && ` (en ${UNITS[unit].many})`}
        </label>
        <input
          id="ajuste-cantidad"
          className={FIELD}
          inputMode="decimal"
          placeholder="-2"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <p className="text-body-sm text-on-surface-variant">Usá un número negativo para restar</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ajuste-motivo" className="text-label-lg text-on-surface">
          Motivo
        </label>
        <select
          id="ajuste-motivo"
          className={FIELD}
          value={reason}
          onChange={(e) => setReason(e.target.value as AdjustmentReason | "")}
        >
          <option value="">Elegí un motivo</option>
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <FieldError id="ajuste-error" message={error ?? undefined} />
      <button type="submit" disabled={saving} className={SUBMIT}>
        Guardar ajuste
      </button>
    </form>
  );
}
