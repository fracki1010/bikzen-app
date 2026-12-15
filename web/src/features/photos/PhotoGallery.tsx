import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { photoProblem, uploadPhoto } from "./uploadPhoto";

interface Photo {
  id: string;
  url: string;
  publicId: string;
}

type Owner = { bikeId: string } | { jobId: string };

function ownerQuery(owner: Owner): string {
  return "bikeId" in owner ? `bikeId=${owner.bikeId}` : `jobId=${owner.jobId}`;
}

async function failure(response: Response, fallback: string): Promise<never> {
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? fallback);
}

// Photos of a bike or a job, with upload and delete.
export function PhotoGallery({ owner }: { owner: Owner }) {
  const queryClient = useQueryClient();
  const queryKey = ["photos", ownerQuery(owner)];
  const [error, setError] = useState<string | null>(null);

  const photos = useQuery({
    queryKey,
    queryFn: () => apiJson<Photo[]>(`/api/photos?${ownerQuery(owner)}`),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const upload = useMutation({
    mutationFn: (file: File) =>
      uploadPhoto(file, "bikeId" in owner ? { bikeId: owner.bikeId } : { jobId: owner.jobId }),
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "No se pudo subir la foto."),
  });

  const remove = useMutation({
    mutationFn: async (photoId: string) => {
      const response = await apiFetch(`/api/photos/${photoId}`, { method: "DELETE" });
      if (!response.ok) await failure(response, "No se pudo borrar la foto.");
    },
    onSuccess: refresh,
    onError: (err) => setError(err instanceof Error ? err.message : "No se pudo borrar la foto."),
  });

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = photoProblem(file);
    if (problem) return setError(problem);
    setError(null);
    upload.mutate(file);
  }

  return (
    <section aria-label="Fotos" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-headline-sm font-semibold text-on-surface">Fotos</h2>
        <label className="min-h-11 cursor-pointer rounded-xl bg-primary-container px-4 py-2.5 text-label-lg text-on-primary-container">
          {upload.isPending ? "Subiendo..." : "Agregar foto"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={upload.isPending}
            onChange={onPick}
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
      {photos.isError && <p className="text-body-sm text-error">No se pudieron cargar las fotos.</p>}
      {photos.data && photos.data.length === 0 && <p className="text-body-md text-on-surface-variant">Todavía no hay fotos.</p>}

      {photos.data && photos.data.length > 0 && (
        <ul aria-label="Galería" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.data.map((photo) => (
            <li key={photo.id} className="flex flex-col gap-2">
              <img src={photo.url} alt="Foto de la bicicleta o del trabajo" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm("¿Borrar esta foto? No se puede deshacer.")) remove.mutate(photo.id);
                }}
                className="min-h-11 rounded-lg text-label-lg text-error"
              >
                Borrar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
