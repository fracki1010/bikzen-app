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
  "flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-surface-container-low px-3 py-2 text-label-lg text-on-surface ring-1 ring-outline-variant/50 transition-all duration-150 hover:bg-surface-container active:scale-95 disabled:opacity-50";

// Read-only link the owner can open without signing in. Managed from the bike's ficha.
// Markup follows the Stitch screen "Bikzen - Ficha de bicicleta" (section "Ficha para el dueño").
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
    <section className="space-y-3 rounded-xl bg-surface-container-lowest p-4 ring-1 ring-outline-variant/40">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-headline-sm text-on-surface">Ficha para el dueño</h2>
        {share.isSuccess && share.data.token !== null && (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-label-md ${
              share.data.enabled ? "bg-secondary-container text-on-secondary-fixed-variant" : "bg-surface-container-high text-on-surface-variant"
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
          <div className="flex min-h-11 items-center justify-between rounded-lg bg-surface-container-low px-3 ring-1 ring-outline-variant/30">
            <span className="select-all truncate text-body-md text-on-surface-variant">{shareUrl(share.data.token)}</span>
            <button
              type="button"
              aria-label="Copiar enlace"
              onClick={() => copy(shareUrl(share.data.token!))}
              className="-mr-2 flex min-h-11 min-w-11 items-center justify-center text-on-surface-variant transition-transform duration-150 hover:text-primary active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">content_copy</span>
            </button>
          </div>

          {share.data.enabled ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 xl:grid-cols-2">
              <button type="button" onClick={() => copy(shareUrl(share.data.token!))} className={BUTTON_SECONDARY}>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">content_copy</span>
                <span>Copiar link</span>
              </button>
              <a
                href={whatsappUrl(shareUrl(share.data.token), bikeName)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-surface-container-lowest px-3 py-2 text-label-lg text-primary ring-1 ring-secondary-fixed-dim transition-all duration-150 hover:bg-secondary-container/40 active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chat</span>
                <span>Enviar por WhatsApp</span>
              </a>
            </div>
          ) : (
            <p className="text-body-md text-on-surface-variant">El link está desactivado: nadie puede verlo.</p>
          )}
        </>
      )}

      {share.isSuccess && (
        <div className="flex items-center justify-between pt-1">
          {share.data.token !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={confirmRegenerate}
              className="-ml-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-label-md text-on-surface-variant transition-all duration-150 hover:bg-surface-container active:scale-95 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
              <span>Regenerar link</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => toggle.mutate(!share.data.enabled)}
            className={`-mr-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-label-md transition-all duration-150 hover:bg-surface-container active:scale-95 disabled:opacity-50 ${
              share.data.token !== null && share.data.enabled ? "text-error" : "text-primary"
            }`}
          >
            {share.data.token === null || !share.data.enabled ? (
              <>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                <span>{share.data.token === null ? "Crear link" : "Activar"}</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">block</span>
                <span>Desactivar</span>
              </>
            )}
          </button>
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
