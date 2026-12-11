import { useState } from "react";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";
import { parseMoneyToCents } from "../catalog/money";
import { BrandHeader } from "../../components/BrandHeader";
import { LoadingState } from "../../components/LoadingState";

interface SupplyStock {
  id: string;
  name: string;
  unit: "unit" | "cm";
  unitCostCents: number;
  stockQuantity: number;
}

type Mode = "compra" | "ajuste";

const REASONS = [
  { value: "count", label: "Conteo de stock" },
  { value: "breakage", label: "Rotura" },
  { value: "expiry", label: "Vencido" },
  { value: "other", label: "Otro" },
] as const;

const FIELD =
  "min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-60";

const SUBMIT =
  "min-h-11 w-full rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-surface-container-highest disabled:text-on-surface-variant/60";

const tabClass = (active: boolean) =>
  `min-h-11 rounded-lg text-label-lg transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
    active ? "bg-surface-container-lowest font-semibold text-primary shadow-sm" : "font-medium text-on-surface-variant"
  }`;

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
  const [mode, setMode] = useState<Mode>("compra");
  const [purchaseQty, setPurchaseQty] = useState("");
  const [totalPaid, setTotalPaid] = useState("");
  const [adjustmentQty, setAdjustmentQty] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const selectedId = supplyId || supplies.data?.[0]?.id || "";

  function selectMode(next: Mode) {
    setMode(next);
    setError(null);
    setMessage(null);
  }

  async function onPurchase(event: React.FormEvent) {
    event.preventDefault();
    const quantity = Number(purchaseQty);
    const totalCostCents = parseMoneyToCents(totalPaid);
    if (!Number.isInteger(quantity) || quantity <= 0) return setError("La cantidad debe ser un número entero mayor que cero.");
    if (totalCostCents === null) return setError("El total pagado debe tener hasta dos decimales.");
    setError(null);
    setMessage(null);
    const ok = await postJson(`/api/supplies/${selectedId}/purchases`, { quantity, totalCostCents });
    if (!ok) return setError("No se pudo registrar la compra.");
    setMessage("Compra registrada");
    setPurchaseQty("");
    setTotalPaid("");
    void supplies.refetch();
  }

  async function onAdjustment(event: React.FormEvent) {
    event.preventDefault();
    const quantity = Number(adjustmentQty);
    if (!Number.isInteger(quantity) || quantity === 0) return setError("La cantidad del ajuste debe ser un número entero distinto de cero.");
    if (reason === "") return setError("Elegí un motivo para el ajuste.");
    setError(null);
    setMessage(null);
    const ok = await postJson(`/api/supplies/${selectedId}/adjustments`, { quantity, reason });
    if (!ok) return setError("No se pudo registrar el ajuste.");
    setMessage("Ajuste registrado");
    setAdjustmentQty("");
    setReason("");
    void supplies.refetch();
  }

  if (supplies.isPending)
    return (
      <>
        <BrandHeader />
        <div className="px-4 pt-4">
          <LoadingState rows={3} />
        </div>
      </>
    );
  if (supplies.isError) return <p className="p-4 text-error" role="alert">No se pudo cargar el stock.</p>;

  const items = supplies.data;
  const hasSupplies = items.length > 0;

  return (
    <>
      <BrandHeader />

      <div className="flex flex-col gap-6 px-4 pt-4 pb-6">
        {message && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl bg-primary-container px-4 py-3 text-on-primary shadow-sm"
          >
            <span className="material-symbols-outlined">check_circle</span>
            <span className="text-label-lg font-medium">{message}</span>
          </div>
        )}

        <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Stock</h1>

        <Link
          to="/stock/new"
          className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99]"
        >
          Nuevo insumo
        </Link>

        {hasSupplies ? (
          <ul className="flex flex-col gap-2.5">
            {items.map((supply) => (
              <li key={supply.id}>
                <Link
                  to={`/stock/${supply.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5 transition-transform active:scale-[0.99]"
                >
                  <span className="text-body-lg font-medium text-on-surface">{supply.name}</span>
                  <span className="shrink-0 text-label-lg font-semibold text-on-surface-variant">
                    {supply.stockQuantity} {supply.unit === "cm" ? "cm" : "u."}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <section className="flex flex-col items-center justify-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant">
              <span className="material-symbols-outlined">inventory_2</span>
            </div>
            <p className="text-body-md font-medium text-on-surface-variant">Todavía no hay insumos cargados</p>
          </section>
        )}

        <section className="flex flex-col gap-4 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="insumo-select" className="text-label-lg text-on-surface-variant">
              Insumo
            </label>
            <select
              id="insumo-select"
              className={FIELD}
              disabled={!hasSupplies}
              value={selectedId}
              onChange={(e) => setSupplyId(e.target.value)}
            >
              {hasSupplies ? (
                items.map((supply) => (
                  <option key={supply.id} value={supply.id}>
                    {supply.name}
                  </option>
                ))
              ) : (
                <option value="">Sin insumos disponibles</option>
              )}
            </select>
          </div>

          <div role="tablist" aria-label="Tipo de movimiento" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-container p-1">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "compra"}
              onClick={() => selectMode("compra")}
              className={tabClass(mode === "compra")}
            >
              Registrar compra
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "ajuste"}
              onClick={() => selectMode("ajuste")}
              className={tabClass(mode === "ajuste")}
            >
              Registrar ajuste
            </button>
          </div>

          {mode === "compra" ? (
            <form onSubmit={onPurchase} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cantidad-comprada" className="text-label-lg text-on-surface-variant">
                  Cantidad comprada
                </label>
                <input
                  id="cantidad-comprada"
                  className={FIELD}
                  inputMode="numeric"
                  placeholder="10"
                  disabled={!hasSupplies}
                  value={purchaseQty}
                  onChange={(e) => setPurchaseQty(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="total-pagado" className="text-label-lg text-on-surface-variant">
                  Total pagado
                </label>
                <div className="relative flex items-center">
                  <span className="pointer-events-none absolute left-3 text-body-lg text-on-surface-variant">$</span>
                  <input
                    id="total-pagado"
                    className={`${FIELD} pl-8`}
                    inputMode="decimal"
                    placeholder="0,00"
                    disabled={!hasSupplies}
                    value={totalPaid}
                    onChange={(e) => setTotalPaid(e.target.value)}
                  />
                </div>
              </div>
              {error && (
                <p role="alert" className="text-body-sm text-error">
                  {error}
                </p>
              )}
              <button type="submit" disabled={!hasSupplies} className={SUBMIT}>
                Registrar compra
              </button>
            </form>
          ) : (
            <form onSubmit={onAdjustment} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cantidad-ajuste" className="text-label-lg text-on-surface-variant">
                  Cantidad del ajuste
                </label>
                <input
                  id="cantidad-ajuste"
                  className={FIELD}
                  inputMode="numeric"
                  placeholder="-2"
                  disabled={!hasSupplies}
                  value={adjustmentQty}
                  onChange={(e) => setAdjustmentQty(e.target.value)}
                />
                <p className="text-body-sm text-on-surface-variant">Usá un número negativo para restar</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="motivo-ajuste" className="text-label-lg text-on-surface-variant">
                  Motivo
                </label>
                <select
                  id="motivo-ajuste"
                  className={FIELD}
                  disabled={!hasSupplies}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  <option value="">Elegí un motivo</option>
                  {REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              {error && (
                <p role="alert" className="text-body-sm text-error">
                  {error}
                </p>
              )}
              <button type="submit" disabled={!hasSupplies} className={SUBMIT}>
                Registrar ajuste
              </button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
