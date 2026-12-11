import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { apiJson, ApiRequestError } from "../../lib/api";
import { parseMoneyToCents } from "../catalog/money";
import { FieldError } from "../../components/FieldError";

type AdjustmentReason = "count" | "breakage" | "expiry" | "other";

const REASONS: { value: AdjustmentReason; label: string }[] = [
  { value: "count", label: "Conteo de stock" },
  { value: "breakage", label: "Rotura" },
  { value: "expiry", label: "Vencido" },
  { value: "other", label: "Otro" },
];

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// Shared shell for the two movement screens: back link, fields, error line and fixed submit button.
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
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface-container-low px-4 py-2">
        <Link
          to={backTo}
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">Insumo</span>
        </Link>
      </header>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 px-4 pt-4 pb-36">
        <h1 className="text-headline-lg text-on-surface">{title}</h1>

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-sm">{children}</section>

        <FieldError id="movimiento-error" message={error ?? undefined} />

        <div className="fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm">
          <button
            type="submit"
            disabled={saving}
            className="flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-on-primary shadow-sm transition-all duration-150 hover:bg-primary active:scale-[0.98] disabled:opacity-50"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </>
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
    if (!Number.isInteger(count) || count <= 0) return setError("La cantidad debe ser un número entero mayor que cero.");
    if (totalCostCents === null) return setError("El total pagado debe tener hasta dos decimales.");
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
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar la compra.");
      setSaving(false);
    }
  }

  return (
    <MovementShell
      title="Registrar compra"
      backTo={`/stock/${supplyId}`}
      submitLabel="Guardar compra"
      error={error}
      saving={saving}
      onSubmit={onSubmit}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="compra-cantidad" className="text-label-lg text-on-surface">
          Cantidad comprada
        </label>
        <input
          id="compra-cantidad"
          className={FIELD}
          inputMode="numeric"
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
    if (!Number.isInteger(delta) || delta === 0) return setError("La cantidad debe ser un número entero distinto de cero.");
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
      ]);
      navigate(`/stock/${supplyId}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar el ajuste.");
      setSaving(false);
    }
  }

  return (
    <MovementShell
      title="Registrar ajuste"
      backTo={`/stock/${supplyId}`}
      submitLabel="Guardar ajuste"
      error={error}
      saving={saving}
      onSubmit={onSubmit}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ajuste-cantidad" className="text-label-lg text-on-surface">
          Cantidad del ajuste
        </label>
        <input
          id="ajuste-cantidad"
          className={FIELD}
          inputMode="numeric"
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
    </MovementShell>
  );
}
