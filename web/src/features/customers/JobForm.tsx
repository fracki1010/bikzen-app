import { useState } from "react";
import { Link } from "react-router";
import { apiFetch } from "../../lib/api";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { FieldError } from "../../components/FieldError";
import { formatMoney, parseMoneyToCents } from "../catalog/money";
import { parseQuantity, toInputQuantity } from "../../lib/quantity";
import { photoProblem, uploadPhoto } from "../photos/uploadPhoto";

interface ServiceOption {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  salePriceCents: number;
}

// The recipe comes back only for admins, so staff never see these inputs.
interface ServiceWithRecipe {
  recipe?: { supplyId: string; quantity: number }[];
}

interface SupplyOption {
  id: string;
  name: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function rowKey(row: { serviceId: string; supplyId: string }): string {
  return `${row.serviceId}:${row.supplyId}`;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// Embedded in the bike's drawer: no page header, inline submit, and onSaved runs once the job is stored.
export function JobForm({ bikeId, embedded = false, onSaved }: { bikeId: string; embedded?: boolean; onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => getJson<ServiceOption[]>("/api/services"),
  });

  const [selected, setSelected] = useState<string[]>([]);
  // Typed quantities per "serviceId:supplyId". Empty means the recipe amount applies.
  const [usage, setUsage] = useState<Record<string, string>>({});
  const serviceDetails = useQueries({
    queries: selected.map((serviceId) => ({
      queryKey: ["service", serviceId],
      queryFn: () => getJson<ServiceWithRecipe>(`/api/services/${serviceId}`),
    })),
  });
  const hasRecipes = serviceDetails.some((query) => (query.data?.recipe ?? []).length > 0);
  const supplyList = useQuery({
    queryKey: ["supplies"],
    queryFn: () => getJson<SupplyOption[]>("/api/supplies"),
    enabled: hasRecipes,
  });
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [detail, setDetail] = useState("");
  // Once the user types in the detail, selecting services stops overwriting it.
  const [detailTouched, setDetailTouched] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickPrice, setQuickPrice] = useState("");
  const [quickCost, setQuickCost] = useState("");
  const [quickLines, setQuickLines] = useState<{ name: string; salePriceCents: number; costCents: number }[]>([]);
  const [adjustmentKind, setAdjustmentKind] = useState<"discount" | "surcharge">("discount");
  const [adjustmentAmount, setAdjustmentAmount] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [showQuick, setShowQuick] = useState(false);
  const [showAdjustment, setShowAdjustment] = useState(false);
  const [serviceSearch, setServiceSearch] = useState("");
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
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

  function addQuickLine() {
    const name = quickName.trim();
    const salePriceCents = parseMoneyToCents(quickPrice);
    const costCents = quickCost.trim() === "" ? 0 : parseMoneyToCents(quickCost);
    if (name === "" || salePriceCents === null || costCents === null) {
      return setError("El servicio rápido necesita nombre y precio; el costo es opcional.");
    }
    setError(null);
    setQuickLines((lines) => [...lines, { name, salePriceCents, costCents }]);
    setQuickName("");
    setQuickPrice("");
    setQuickCost("");
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaved(false);
    if (selected.length === 0 && quickLines.length === 0) return setError("Elegí al menos un servicio o agregá un servicio rápido.");
    if (!DATE_PATTERN.test(date)) return setError("Elegí una fecha válida.");

    const usageLines: { serviceId: string; supplyId: string; quantity: number }[] = [];
    for (const row of usageRows) {
      const text = (usage[rowKey(row)] ?? "").trim();
      if (text === "") continue;
      const quantity = parseQuantity(text);
      if (quantity === null || quantity <= 0) {
        return setError("Cada cantidad usada necesita ser mayor que cero, con hasta tres decimales.");
      }
      usageLines.push({ serviceId: row.serviceId, supplyId: row.supplyId, quantity });
    }
    let adjustmentCents = 0;
    if (adjustmentAmount.trim() !== "") {
      const amount = parseMoneyToCents(adjustmentAmount);
      if (amount === null || amount <= 0) return setError("El descuento o recargo debe ser un monto mayor que cero.");
      adjustmentCents = adjustmentKind === "discount" ? -amount : amount;
    }
    setError(null);

    const response = await apiFetch(`/api/bikes/${bikeId}/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        serviceIds: selected,
        customLines: quickLines.map(({ name, salePriceCents, costCents }) => ({ name, salePriceCents, costCents })),
        adjustmentCents,
        adjustmentReason: adjustmentReason.trim() || null,
        date,
        notes: notes.trim() || null,
        detail: detail.trim() || null,
        usage: usageLines,
      }),
    });
    if (!response.ok) return setError("No se pudo guardar el trabajo.");
    const created = (await response.json()) as { id: string };

    // Photos belong to the job, so they are uploaded now that it has an id.
    let failedPhotos = 0;
    for (const file of pendingPhotos) {
      try {
        await uploadPhoto(file, { bikeId, jobId: created.id });
      } catch {
        failedPhotos += 1;
      }
    }
    setPendingPhotos([]);
    setShowQuick(false);
    setShowAdjustment(false);
    setServiceSearch("");
    setSaved(true);
    if (embedded && failedPhotos === 0) onSaved?.();
    if (failedPhotos > 0) {
      setError(`El trabajo se guardó, pero ${failedPhotos} foto(s) no se pudieron subir. Podés agregarlas desde la ficha del trabajo.`);
    }
    setSelected([]);
    setUsage({});
    setDate("");
    setNotes("");
    setDetail("");
    setDetailTouched(false);
    setQuickLines([]);
    setAdjustmentAmount("");
    setAdjustmentReason("");
    await queryClient.invalidateQueries({ queryKey: ["jobs", bikeId] });
    await queryClient.invalidateQueries({ queryKey: ["supplyUsage"] });
  }

  const activeServices = (services.data ?? []).filter((service) => service.active);
  const visibleServices = activeServices.filter((service) =>
    service.name.toLowerCase().includes(serviceSearch.trim().toLowerCase()),
  );

  function onPickPhotos(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const problem = files.map(photoProblem).find(Boolean);
    if (problem) return setError(problem);
    setError(null);
    setPendingPhotos((current) => [...current, ...files]);
  }

  // One input per recipe line of each selected service, in the order the services were picked.
  const usageRows = selected.flatMap((serviceId, index) => {
    const serviceName = activeServices.find((service) => service.id === serviceId)?.name ?? "";
    return (serviceDetails[index]?.data?.recipe ?? []).map((line) => ({
      serviceId,
      serviceName,
      supplyId: line.supplyId,
      supplyName: supplyList.data?.find((supply) => supply.id === line.supplyId)?.name ?? line.supplyId,
      defaultQuantity: line.quantity,
    }));
  });

  return (
    <>
      {!embedded && (
        <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
          <Link
            to={`/bikes/${bikeId}`}
            className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
          >
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
            <span className="text-headline-sm font-bold tracking-tight">Bici</span>
          </Link>
        </header>
      )}

      <form
        onSubmit={onSubmit}
        noValidate
        className={
          embedded
            ? "flex flex-col gap-5 pb-2"
            : "flex flex-col gap-5 px-4 pt-4 pb-36 lg:mx-auto lg:max-w-2xl lg:pb-32"
        }
      >
        {!embedded && <h1 className="text-headline-lg text-on-surface">Registrar trabajo</h1>}

        {saved && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl bg-primary-container px-4 py-3 text-on-primary shadow-card"
          >
            <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
            <span className="text-label-lg font-medium">Trabajo registrado</span>
          </div>
        )}

        <section aria-label="Servicios" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <h2 className="text-label-lg text-on-surface">Servicios</h2>
          {services.isSuccess && activeServices.length === 0 && (
            <p className="text-body-md text-on-surface-variant">
              Todavía no hay servicios activos. Podés cargarlos en Catálogo.
            </p>
          )}
          {activeServices.length > 0 && (
            <input
              type="search"
              aria-label="Buscar servicio"
              placeholder="Buscar servicio"
              className={FIELD}
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
            />
          )}
          <ul aria-label="Servicios disponibles" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visibleServices.map((service) => {
              const isSelected = selected.includes(service.id);
              return (
                <li key={service.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggle(service.id)}
                    className={`flex min-h-11 w-full flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-colors ${
                      isSelected ? "border-primary bg-primary-container/20" : "border-outline-variant bg-surface-container-lowest"
                    }`}
                  >
                    <span className="text-body-lg font-semibold text-on-surface">{service.name}</span>
                    <span className="text-body-md text-on-surface-variant">{formatMoney(service.salePriceCents)}</span>
                    {isSelected && <span className="text-label-lg text-primary">Seleccionado</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {activeServices.length > 0 && visibleServices.length === 0 && (
            <p className="text-body-md text-on-surface-variant">Ningún servicio coincide con la búsqueda.</p>
          )}
        </section>

        {usageRows.length > 0 && (
          <fieldset className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
            <legend className="mb-1 text-label-lg text-on-surface">Insumos usados</legend>
            <p className="text-body-sm text-on-surface-variant">
              Dejá vacío para usar la cantidad de la receta.
            </p>
            {usageRows.map((row) => (
              <label key={rowKey(row)} className="flex flex-col gap-1.5">
                <span className="text-body-md text-on-surface">
                  {row.serviceName} · {row.supplyName}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={toInputQuantity(row.defaultQuantity)}
                  className={FIELD}
                  value={usage[rowKey(row)] ?? ""}
                  onChange={(e) => setUsage((current) => ({ ...current, [rowKey(row)]: e.target.value }))}
                />
              </label>
            ))}
          </fieldset>
        )}

        {quickLines.length > 0 && (
          <section aria-label="Servicios rápidos agregados" className="flex flex-col gap-2 rounded-xl bg-surface-container-lowest p-5 shadow-card">
            <h2 className="text-label-lg text-on-surface">Servicios rápidos</h2>
            <ul className="flex flex-col gap-1.5">
              {quickLines.map((line, index) => (
                <li key={index} className="flex items-center justify-between gap-3 text-body-md text-on-surface">
                  <span>
                    {line.name} · {formatMoney(line.salePriceCents)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickLines((lines) => lines.filter((_, i) => i !== index))}
                    className="min-h-11 text-label-lg text-error"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {showQuick ? (
          <section aria-label="Nuevo servicio rápido" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
            <h2 className="text-headline-sm font-semibold text-on-surface">Nuevo servicio rápido</h2>
            <p className="text-body-sm text-on-surface-variant">Un trabajo puntual que no está en el catálogo.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input aria-label="Nombre del servicio rápido" placeholder="Ej: Cambio de cámara" className={FIELD} value={quickName} onChange={(e) => setQuickName(e.target.value)} />
              <input aria-label="Precio del servicio rápido" inputMode="decimal" placeholder="Precio" className={FIELD} value={quickPrice} onChange={(e) => setQuickPrice(e.target.value)} />
              <input aria-label="Costo del servicio rápido" inputMode="decimal" placeholder="Costo (opcional)" className={FIELD} value={quickCost} onChange={(e) => setQuickCost(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={addQuickLine} className="min-h-11 rounded-xl bg-primary-container px-4 text-label-lg text-on-primary-container">
                Agregar a la lista
              </button>
              <button type="button" onClick={() => setShowQuick(false)} className="min-h-11 rounded-xl px-4 text-label-lg text-on-surface-variant">
                Cerrar
              </button>
            </div>
          </section>
        ) : (
          <button type="button" onClick={() => setShowQuick(true)} className="min-h-11 self-start rounded-xl px-4 text-label-lg text-primary">
            Agregar servicio rápido
          </button>
        )}

        {showAdjustment ? (
          <section aria-label="Descuento o recargo" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
            <h2 className="text-headline-sm font-semibold text-on-surface">Descuento o recargo</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select aria-label="Tipo de ajuste" className={FIELD} value={adjustmentKind} onChange={(e) => setAdjustmentKind(e.target.value as "discount" | "surcharge")}>
                <option value="discount">Descuento</option>
                <option value="surcharge">Recargo</option>
              </select>
              <input aria-label="Monto del ajuste" inputMode="decimal" placeholder="Monto" className={FIELD} value={adjustmentAmount} onChange={(e) => setAdjustmentAmount(e.target.value)} />
              <input aria-label="Motivo del ajuste" placeholder="Motivo (opcional)" className={FIELD} value={adjustmentReason} onChange={(e) => setAdjustmentReason(e.target.value)} />
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAdjustment(false);
                setAdjustmentAmount("");
                setAdjustmentReason("");
              }}
              className="min-h-11 self-start rounded-xl px-4 text-label-lg text-error"
            >
              Quitar descuento o recargo
            </button>
          </section>
        ) : (
          <button type="button" onClick={() => setShowAdjustment(true)} className="min-h-11 self-start rounded-xl px-4 text-label-lg text-primary">
            Agregar descuento o recargo
          </button>
        )}

        <section aria-label="Fotos del trabajo" className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-headline-sm font-semibold text-on-surface">Fotos</h2>
            <label className="min-h-11 cursor-pointer rounded-xl bg-primary-container px-4 py-2.5 text-label-lg text-on-primary-container">
              Agregar foto
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onPickPhotos} />
            </label>
          </div>
          {pendingPhotos.length === 0 ? (
            <p className="text-body-md text-on-surface-variant">Todavía no elegiste fotos. Se suben al guardar el trabajo.</p>
          ) : (
            <ul aria-label="Fotos elegidas" className="flex flex-col gap-1.5">
              {pendingPhotos.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 text-body-md text-on-surface">
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setPendingPhotos((current) => current.filter((_, i) => i !== index))}
                    className="min-h-11 text-label-lg text-error"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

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

        <div
          className={
            embedded ? "pt-2" : "fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm lg:bottom-0 lg:left-60"
          }
        >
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
