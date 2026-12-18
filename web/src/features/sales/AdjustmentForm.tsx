import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiRequestError } from "../../lib/api";
import { parseMoneyToCents } from "../catalog/money";

// Reasons the admin uses most. Tapping one fills the reason; it stays editable.
export const SUGGESTED_ADJUSTMENT_REASONS = [
  "Cambio para el cajón",
  "Retiro para depósito",
  "Propina",
  "Faltante encontrado",
  "Sobrante encontrado",
  "Gasto chico sin factura",
] as const;

const FIELD =
  "min-h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
const SEGMENT = "min-h-11 flex-1 rounded-xl px-3 text-label-lg font-semibold transition-colors";
const CHIP = "min-h-11 rounded-full px-4 text-label-md font-medium transition-colors";

// Cash movement that is not a sale, purchase or customer payment. Needs an open session; the reason is mandatory.
export function AdjustmentForm({ onSaved }: { onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const adjust = useMutation({
    mutationFn: async (input: { direction: "in" | "out"; amountCents: number; reason: string }) => {
      const response = await apiFetch("/api/cash/adjustments", { method: "POST", body: JSON.stringify(input) });
      if (!response.ok) throw new ApiRequestError(response.status, "ADJUSTMENT_FAILED", "No se pudo registrar el ajuste.");
    },
    onSuccess: async () => {
      await Promise.all(
        ["cashCurrent", "cashSessions", "cashSession"].map((queryKey) => queryClient.invalidateQueries({ queryKey: [queryKey] })),
      );
      onSaved();
    },
    onError: (err) => setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar el ajuste."),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const cents = parseMoneyToCents(amount);
    const text = reason.trim();
    if (cents === null || cents <= 0) {
      setError("Ingresá un monto mayor a cero.");
      return;
    }
    if (text === "") {
      setError("Elegí un motivo o escribí uno.");
      return;
    }
    setError(null);
    adjust.mutate({ direction, amountCents: cents, reason: text });
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Registrar ajuste" className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Tipo de ajuste" className="flex gap-2">
        {(["in", "out"] as const).map((value) => {
          const checked = direction === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => setDirection(value)}
              className={`${SEGMENT} ${
                checked ? "bg-primary-container text-on-primary-container" : "bg-surface-container-lowest text-on-surface"
              }`}
            >
              {value === "in" ? "Ingreso" : "Egreso"}
            </button>
          );
        })}
      </div>

      <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
        Monto
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className={FIELD} />
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-label-lg text-on-surface">Motivo</span>
        <div role="group" aria-label="Motivos sugeridos" className="flex flex-wrap gap-2">
          {SUGGESTED_ADJUSTMENT_REASONS.map((suggested) => {
            const selected = reason === suggested;
            return (
              <button
                key={suggested}
                type="button"
                aria-pressed={selected}
                onClick={() => setReason(suggested)}
                className={`${CHIP} ${
                  selected ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                }`}
              >
                {suggested}
              </button>
            );
          })}
        </div>
        <input
          aria-label="Motivo personalizado"
          maxLength={120}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="O escribí otro motivo"
          className={FIELD}
        />
      </div>

      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={adjust.isPending}
        className="min-h-12 w-full rounded-2xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
      >
        {adjust.isPending ? "Registrando..." : "Registrar ajuste"}
      </button>
    </form>
  );
}
