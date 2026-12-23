import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiJson, ApiRequestError } from "../../lib/api";

const FIELD =
  "min-h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
const BUTTON =
  "min-h-12 w-full rounded-2xl px-4 text-label-lg font-semibold transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

const ERRORS: Record<string, string> = {
  ALREADY_CANCELLED: "Esta venta ya estaba anulada.",
  CASH_CLOSED: "Solo se pueden anular ventas de la caja abierta.",
  DEBT_ALREADY_PAID: "El cliente ya pagó parte de esta venta a cuenta, por eso no se puede anular.",
};

// Cancels a sale, or a job charge, of the open cash session. The reason is mandatory.
export function CancelSaleForm({ saleId, isJob }: { saleId: string; isJob: boolean }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Cancelling touches cash, stock, debts, jobs and bike history, so every query on screen is refreshed.
  const refresh = () => queryClient.invalidateQueries();

  const cancel = useMutation({
    mutationFn: (text: string) =>
      apiJson(`/api/sales/${saleId}/cancel`, { method: "POST", body: JSON.stringify({ reason: text }) }),
    onSuccess: refresh,
    onError: (err) => {
      const code = err instanceof ApiRequestError ? err.code : "";
      setError(ERRORS[code] ?? "No se pudo anular. Probá de nuevo.");
      // These two leave the sale as it was. After any other failure it may already be cancelled (a lost response, for example).
      if (code !== "CASH_CLOSED" && code !== "DEBT_ALREADY_PAID") void refresh();
    },
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = reason.trim();
    if (text === "") {
      setError("Escribí el motivo de la anulación.");
      return;
    }
    setError(null);
    cancel.mutate(text);
  }

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className={`${BUTTON} bg-surface-container text-error`}>
        {isJob ? "Anular cobro" : "Anular venta"}
      </button>
    );
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Anular" className="flex flex-col gap-3">
      <p className="text-body-sm text-on-surface-variant">
        {isJob ? "El trabajo queda listo para cobrarse de nuevo." : "Los productos vuelven al stock."} Lo cobrado en efectivo sale
        de la caja y lo que quedó a cuenta deja de deberse. No se puede deshacer.
      </p>
      <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
        Motivo de la anulación
        {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- the form opens on request, focus goes to its only field */}
        <input autoFocus maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} />
      </label>
      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
      <button type="submit" disabled={cancel.isPending} className={`${BUTTON} bg-error-container text-on-error-container`}>
        {cancel.isPending ? "Anulando..." : "Confirmar anulación"}
      </button>
    </form>
  );
}
