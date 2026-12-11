import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson } from "../../lib/api";

interface ShareState {
  enabled: boolean;
  token: string | null;
}

export function shareUrl(token: string): string {
  return `${window.location.origin}/share/${token}`;
}

// WhatsApp opens with the message ready; the owner only has to pick the contact.
export function whatsappUrl(link: string, bikeName: string): string {
  const text = `Ficha de tu bicicleta ${bikeName}: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const BUTTON_SECONDARY =
  "flex min-h-11 flex-1 items-center justify-center rounded-xl border border-primary px-3 text-label-lg font-semibold text-primary disabled:opacity-50";

// Read-only link the owner can open without signing in. Staff and admin manage it from the bike's ficha.
export function BikeSharePanel({ bikeId, bikeName }: { bikeId: string; bikeName: string }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const share = useQuery({
    queryKey: ["bikeShare", bikeId],
    queryFn: async () => {
      const response = await apiFetch(`/api/bikes/${bikeId}/share`);
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      return (await response.json()) as ShareState;
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["bikeShare", bikeId] });

  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      apiJson(`/api/bikes/${bikeId}/share`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
    onMutate: () => {
      setError(null);
      setNotice(null);
    },
    onSuccess: async (_data, enabled) => {
      setNotice(enabled ? "Link activado." : "Link desactivado. El dueño ya no puede verlo.");
      await refresh();
    },
    onError: () => setError("No se pudo actualizar el link."),
  });

  const regenerate = useMutation({
    mutationFn: () => apiJson<{ token: string }>(`/api/bikes/${bikeId}/share/regenerate`, { method: "POST" }),
    onMutate: () => {
      setError(null);
      setNotice(null);
    },
    onSuccess: async () => {
      setNotice("Link nuevo creado. El anterior ya no funciona.");
      await refresh();
    },
    onError: () => setError("No se pudo regenerar el link."),
  });

  const busy = toggle.isPending || regenerate.isPending;

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copiado.");
    } catch {
      setError("No se pudo copiar. Seleccioná el link y copialo a mano.");
    }
  }

  function confirmRegenerate() {
    if (window.confirm("El link actual dejará de funcionar. ¿Querés crear uno nuevo?")) regenerate.mutate();
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-headline-sm font-semibold text-on-surface">Ficha para el dueño</h2>
        {share.isSuccess && (
          <span
            className={`rounded-full px-3 py-1 text-label-md font-semibold ${
              share.data.enabled ? "bg-primary-container text-on-primary" : "bg-surface-container text-on-surface-variant"
            }`}
          >
            {share.data.enabled ? "Activo" : "Desactivado"}
          </span>
        )}
      </div>

      {share.isPending && <p className="text-body-md text-on-surface-variant">Cargando link…</p>}
      {share.isError && (
        <p className="text-error" role="alert">
          No se pudo cargar el link.
        </p>
      )}

      {share.isSuccess && share.data.token === null && (
        <p className="text-body-md text-on-surface-variant">
          Creá un link de solo lectura para mandárselo al dueño con los servicios y el total gastado.
        </p>
      )}

      {share.isSuccess && share.data.token !== null && (
        <>
          <p className="break-all rounded-lg bg-surface-container-low px-3 py-2.5 text-body-sm text-on-surface">
            {shareUrl(share.data.token)}
          </p>
          {share.data.enabled ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => copy(shareUrl(share.data.token!))}
                className={BUTTON_SECONDARY}
              >
                Copiar link
              </button>
              <a
                href={whatsappUrl(shareUrl(share.data.token), bikeName)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-primary-container px-3 text-label-lg font-semibold text-on-primary"
              >
                Enviar por WhatsApp
              </a>
            </div>
          ) : (
            <p className="text-body-md text-on-surface-variant">El link está desactivado: nadie puede verlo.</p>
          )}
        </>
      )}

      {share.isSuccess && (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => toggle.mutate(!share.data.enabled)}
            className="min-h-11 text-label-lg font-semibold text-primary disabled:opacity-50"
          >
            {share.data.token === null ? "Crear link" : share.data.enabled ? "Desactivar link" : "Activar link"}
          </button>
          {share.data.token !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={confirmRegenerate}
              className="min-h-11 text-label-lg font-semibold text-error disabled:opacity-50"
            >
              Regenerar link
            </button>
          )}
        </div>
      )}

      {notice && (
        <p role="status" className="text-body-sm text-on-surface-variant">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
