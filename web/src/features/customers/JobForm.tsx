import { useState } from "react";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FieldError } from "../../components/FieldError";
import { formatMoney } from "../catalog/money";

interface ServiceOption {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  salePriceCents: number;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function JobForm({ bikeId }: { bikeId: string }) {
  const queryClient = useQueryClient();
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => getJson<ServiceOption[]>("/api/services"),
  });

  const [selected, setSelected] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [detail, setDetail] = useState("");
  // Once the user types in the detail, selecting services stops overwriting it.
  const [detailTouched, setDetailTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function toggle(serviceId: string) {
    const next = selected.includes(serviceId) ? selected.filter((id) => id !== serviceId) : [...selected, serviceId];
    setSelected(next);
    if (!detailTouched) setDetail(descriptionsFor(next));
  }

  // Base text of the chosen services, in catalog order, one per line.
  function descriptionsFor(ids: string[]): string {
    return (services.data ?? [])
      .filter((service) => ids.includes(service.id) && service.description)
      .map((service) => service.description)
      .join("\n");
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaved(false);
    if (selected.length === 0) return setError("Elegí al menos un servicio.");
    if (!DATE_PATTERN.test(date)) return setError("Elegí una fecha válida.");
    setError(null);

    const response = await apiFetch(`/api/bikes/${bikeId}/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ serviceIds: selected, date, notes: notes.trim() || null, detail: detail.trim() || null }),
    });
    if (!response.ok) return setError("No se pudo guardar el trabajo.");
    setSaved(true);
    setSelected([]);
    setDate("");
    setNotes("");
    setDetail("");
    setDetailTouched(false);
    await queryClient.invalidateQueries({ queryKey: ["jobs", bikeId] });
  }

  const activeServices = (services.data ?? []).filter((service) => service.active);

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
        <Link
          to={`/bikes/${bikeId}`}
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">Bici</span>
        </Link>
      </header>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 px-4 pt-4 pb-36">
        <h1 className="text-headline-lg text-on-surface">Registrar trabajo</h1>

        {saved && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl bg-primary-container px-4 py-3 text-on-primary shadow-card"
          >
            <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
            <span className="text-label-lg font-medium">Trabajo registrado</span>
          </div>
        )}

        <fieldset className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <legend className="mb-1 text-label-lg text-on-surface">Servicios</legend>
          {services.isSuccess && activeServices.length === 0 && (
            <p className="text-body-md text-on-surface-variant">
              Todavía no hay servicios activos. Podés cargarlos en Catálogo.
            </p>
          )}
          {activeServices.map((service) => (
            <label key={service.id} className="flex min-h-11 items-center gap-3 text-body-lg text-on-surface">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={selected.includes(service.id)}
                onChange={() => toggle(service.id)}
              />
              <span className="flex-1">{service.name}</span>
              <span className="text-body-md font-medium text-on-surface">{formatMoney(service.salePriceCents)}</span>
            </label>
          ))}
        </fieldset>

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="fecha" className="text-label-lg text-on-surface">
              Fecha
            </label>
            <input
              id="fecha"
              type="date"
              className={FIELD}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="detalle" className="text-label-lg text-on-surface">
              Detalle para el cliente
            </label>
            <textarea
              id="detalle"
              rows={3}
              placeholder="Qué se hizo, en palabras que el dueño entienda"
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              value={detail}
              onChange={(e) => {
                setDetail(e.target.value);
                setDetailTouched(true);
              }}
            />
            <p className="text-body-sm text-on-surface-variant">Se muestra al dueño en la ficha compartida.</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="notas" className="text-label-lg text-on-surface">
              Notas internas
            </label>
            <textarea
              id="notas"
              rows={3}
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </section>

        <FieldError id="trabajo-error" message={error ?? undefined} />

        <div className="fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm">
          <button
            type="submit"
            className="flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-on-primary shadow-card transition-all duration-150 hover:bg-primary active:scale-[0.98]"
          >
            Guardar trabajo
          </button>
        </div>
      </form>
    </>
  );
}
