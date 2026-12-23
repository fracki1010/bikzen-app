import type { SupplyUnit } from "../../lib/units";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { costCents, profitCents, salePriceCents } from "@bikzen/shared";
import { FieldError } from "../../components/FieldError";
import { LoadingState } from "../../components/LoadingState";
import { formatMoney, parseMoneyToCents, toInputMoney } from "./money";
import { parseQuantity, toInputQuantity } from "../../lib/quantity";

interface SupplyOption {
  id: string;
  name: string;
  unit: SupplyUnit;
  unitCostCents: number;
}

interface RecipeRow {
  supplyId: string;
  quantity: string;
  // UI helper only: bikes one unit of the supply serves. Fills quantity as 1 / bikes; not stored.
  bikesPerUnit: string;
}

interface ServiceFields {
  name: string;
  description: string;
  labor: string;
  margin: string;
  active: boolean;
  recipe: RecipeRow[];
}

interface ServiceDetailForEdit {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  laborCents: number;
  marginPercent: number;
  recipe: { supplyId: string; quantity: number }[];
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const SECONDARY =
  "flex min-h-11 items-center justify-center rounded-xl border border-primary px-4 text-label-lg font-semibold text-primary transition-transform active:scale-[0.99]";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

function useSupplies() {
  return useQuery({
    queryKey: ["supplies"],
    queryFn: () => getJson<SupplyOption[]>("/api/supplies"),
  });
}

// Shared by create and edit. The recipe is a list, so a service can use several supplies.
function ServiceForm({
  title,
  backTo,
  backLabel,
  initial,
  showActive,
  onSave,
}: {
  title: string;
  backTo: string;
  backLabel: string;
  initial: ServiceFields;
  showActive: boolean;
  onSave: (fields: ServiceFields) => Promise<void>;
}) {
  const supplies = useSupplies();
  const [fields, setFields] = useState<ServiceFields>(initial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const preview = useMemo(() => {
    const laborCents = parseMoneyToCents(fields.labor);
    const marginPercent = Number(fields.margin);
    if (laborCents === null || !Number.isInteger(marginPercent) || marginPercent < 0) return null;
    const lines = fields.recipe.flatMap((row) => {
      const supply = (supplies.data ?? []).find((s) => s.id === row.supplyId);
      const qty = parseQuantity(row.quantity);
      return supply && qty !== null && qty > 0 ? [{ unitCostCents: supply.unitCostCents, quantity: qty }] : [];
    });
    const cost = costCents(laborCents, lines);
    const sale = salePriceCents(cost, marginPercent, null);
    return { sale, profit: profitCents(sale, cost) };
  }, [fields, supplies.data]);

  function updateRow(index: number, patch: Partial<RecipeRow>) {
    setFields((current) => ({
      ...current,
      recipe: current.recipe.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  }

  function removeRow(index: number) {
    setFields((current) => ({ ...current, recipe: current.recipe.filter((_, i) => i !== index) }));
  }

  function addRow() {
    setFields((current) => ({ ...current, recipe: [...current.recipe, { supplyId: "", quantity: "1", bikesPerUnit: "" }] }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const laborCents = parseMoneyToCents(fields.labor);
    const marginPercent = Number(fields.margin);
    const recipeErrors = fields.recipe.some(
      (row) => row.supplyId === "" || (parseQuantity(row.quantity) ?? 0) <= 0,
    );
    const errors: Record<string, string | undefined> = {
      name: fields.name.trim() === "" ? "El nombre es obligatorio." : undefined,
      labor: laborCents === null ? "Ingresá un monto válido, por ejemplo 25,00." : undefined,
      margin: !Number.isInteger(marginPercent) || marginPercent < 0 ? "El margen debe ser un número entero." : undefined,
      recipe: recipeErrors ? "Cada insumo necesita una cantidad mayor que cero, con hasta tres decimales." : undefined,
    };
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean) || laborCents === null) return;
    setServerError(null);
    setSaving(true);
    try {
      await onSave({ ...fields, name: fields.name.trim() });
    } catch (err) {
      setServerError(err instanceof ApiRequestError ? err.message : "No se pudo guardar el servicio.");
      setSaving(false);
    }
  }

  const tone = (invalid: boolean) => (invalid ? "border-error focus:border-error focus:ring-error/20" : "");

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
        <Link
          to={backTo}
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">{backLabel}</span>
        </Link>
      </header>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 px-4 pt-4 pb-36">
        <h1 className="text-headline-lg text-on-surface">{title}</h1>

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-nombre" className="text-label-lg text-on-surface">
              Nombre
            </label>
            <input
              id="servicio-nombre"
              type="text"
              placeholder="Ej: Service básico"
              value={fields.name}
              onChange={(e) => setFields({ ...fields, name: e.target.value })}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "servicio-nombre-error" : undefined}
              className={`${FIELD} ${tone(Boolean(fieldErrors.name))}`}
            />
            <FieldError id="servicio-nombre-error" message={fieldErrors.name} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-descripcion" className="text-label-lg text-on-surface">
              Descripción para el cliente
            </label>
            <textarea
              id="servicio-descripcion"
              rows={3}
              placeholder="Ej: Limpieza y engrase de la cadena"
              value={fields.description}
              onChange={(e) => setFields({ ...fields, description: e.target.value })}
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <p className="text-body-sm text-on-surface-variant">Opcional. Se precarga en cada trabajo de este servicio y se puede ajustar.</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-mano-obra" className="text-label-lg text-on-surface">
              Mano de obra
            </label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3.5 text-body-lg text-on-surface-variant">$</span>
              <input
                id="servicio-mano-obra"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={fields.labor}
                onChange={(e) => setFields({ ...fields, labor: e.target.value })}
                aria-invalid={Boolean(fieldErrors.labor)}
                aria-describedby={fieldErrors.labor ? "servicio-mano-obra-error" : undefined}
                className={`${FIELD} pl-8 ${tone(Boolean(fieldErrors.labor))}`}
              />
            </div>
            <FieldError id="servicio-mano-obra-error" message={fieldErrors.labor} />
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-label-lg text-on-surface">Insumos</h2>
            <p className="text-body-sm text-on-surface-variant">
              Cantidad por servicio, en la unidad del insumo. Ejemplo: si 1 bidón de aceite rinde para 20 bicicletas, escribí 20 en la pregunta y la cantidad se completa sola (0,05).
            </p>
            {supplies.isPending && <LoadingState rows={1} />}
            {supplies.isSuccess && fields.recipe.length === 0 && (
              <p className="text-body-md text-on-surface-variant">Este servicio no usa insumos.</p>
            )}
            {fields.recipe.map((row, index) => (
              <div key={index} className="flex flex-col gap-2 rounded-lg bg-surface-container-low p-3">
                <label htmlFor={`insumo-${index}`} className="text-body-sm text-on-surface-variant">
                  Insumo
                </label>
                <select
                  id={`insumo-${index}`}
                  value={row.supplyId}
                  onChange={(e) => updateRow(index, { supplyId: e.target.value })}
                  className={FIELD}
                >
                  <option value="">Elegí un insumo</option>
                  {(supplies.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <label htmlFor={`rinde-${index}`} className="text-body-sm text-on-surface-variant">
                  ¿Cuántas bicicletas rinde este insumo?
                </label>
                <input
                  id={`rinde-${index}`}
                  type="text"
                  inputMode="numeric"
                  placeholder="Ej: 20"
                  value={row.bikesPerUnit}
                  onChange={(e) => {
                    const bikes = Number(e.target.value.trim());
                    const patch: Partial<RecipeRow> = { bikesPerUnit: e.target.value };
                    // One unit serves N bikes, so each bike uses 1 / N of it (three decimals at most).
                    if (Number.isInteger(bikes) && bikes > 0) patch.quantity = toInputQuantity(Math.round((1000 / bikes)) / 1000);
                    updateRow(index, patch);
                  }}
                  className={FIELD}
                />
                <label htmlFor={`cantidad-${index}`} className="text-body-sm text-on-surface-variant">
                  Cantidad por bicicleta
                </label>
                <input
                  id={`cantidad-${index}`}
                  type="text"
                  inputMode="decimal"
                  value={row.quantity}
                  onChange={(e) => updateRow(index, { quantity: e.target.value })}
                  className={FIELD}
                />
                <button
                  type="button"
                  onClick={() => removeRow(index)}
                  className="self-start text-label-md font-semibold text-error"
                >
                  Quitar insumo
                </button>
              </div>
            ))}
            <FieldError id="receta-error" message={fieldErrors.recipe} />
            <button type="button" onClick={addRow} className={SECONDARY}>
              Agregar insumo
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-margen" className="text-label-lg text-on-surface">
              Margen (%)
            </label>
            <input
              id="servicio-margen"
              type="text"
              inputMode="numeric"
              value={fields.margin}
              onChange={(e) => setFields({ ...fields, margin: e.target.value })}
              aria-invalid={Boolean(fieldErrors.margin)}
              aria-describedby={fieldErrors.margin ? "servicio-margen-error" : undefined}
              className={`${FIELD} ${tone(Boolean(fieldErrors.margin))}`}
            />
            <FieldError id="servicio-margen-error" message={fieldErrors.margin} />
          </div>

          {showActive && (
            <label className="flex min-h-11 items-center gap-2 text-body-md text-on-surface">
              <input
                type="checkbox"
                checked={fields.active}
                onChange={(e) => setFields({ ...fields, active: e.target.checked })}
                className="size-5 accent-primary"
              />
              Activo
            </label>
          )}

          {preview && (
            <dl className="flex flex-col gap-1 rounded-lg bg-surface-container-low p-3.5 text-body-md text-on-surface-variant">
              <div className="flex justify-between">
                <dt>Precio de venta</dt>
                <dd className="font-semibold text-on-surface">{formatMoney(preview.sale)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Ganancia</dt>
                <dd className="font-semibold text-on-surface">{formatMoney(preview.profit)}</dd>
              </div>
            </dl>
          )}
        </section>

        {serverError && (
          <p role="alert" className="text-body-sm text-error">
            {serverError}
          </p>
        )}

        <div className="fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm lg:bottom-0 lg:left-60">
          <button
            type="submit"
            disabled={saving}
            className="flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-on-primary shadow-card transition-all duration-150 hover:bg-primary active:scale-[0.98] disabled:opacity-50"
          >
            Guardar servicio
          </button>
        </div>
      </form>
    </>
  );
}

const EMPTY_FIELDS: ServiceFields = { name: "", description: "", labor: "", margin: "10", active: true, recipe: [] };

// Admin-only: the backend rejects service creation for staff.
export function NewServicePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return (
    <ServiceForm
      title="Nuevo servicio"
      backTo="/catalog"
      backLabel="Catálogo"
      initial={EMPTY_FIELDS}
      showActive={false}
      onSave={async (fields) => {
        await apiJson("/api/services", {
          method: "POST",
          body: JSON.stringify({
            name: fields.name,
            description: fields.description.trim() || null,
            laborCents: parseMoneyToCents(fields.labor),
            marginPercent: Number(fields.margin),
            priceOverrideCents: null,
            recipe: toRecipe(fields.recipe),
          }),
        });
        await queryClient.invalidateQueries({ queryKey: ["services"] });
        navigate("/catalog");
      }}
    />
  );
}

// Admin-only. Saving replaces the recipe with the rows on screen, so every line is loaded first.
export function EditServicePage() {
  const { serviceId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const service = useQuery({
    queryKey: ["service", serviceId],
    queryFn: () => getJson<ServiceDetailForEdit>(`/api/services/${serviceId}`),
  });

  if (service.isPending) return <p className="p-4">Cargando servicio…</p>;
  if (service.isError) return <p className="p-4 text-error" role="alert">No se pudo cargar el servicio.</p>;

  const data = service.data;
  return (
    <ServiceForm
      key={data.id}
      title="Editar servicio"
      backTo={`/services/${serviceId}`}
      backLabel="Servicio"
      initial={{
        name: data.name,
        description: data.description ?? "",
        labor: toInputMoney(data.laborCents),
        margin: String(data.marginPercent),
        active: data.active,
        recipe: data.recipe.map((line) => ({ supplyId: line.supplyId, quantity: toInputQuantity(line.quantity), bikesPerUnit: "" })),
      }}
      showActive
      onSave={async (fields) => {
        await apiJson(`/api/services/${serviceId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: fields.name,
            description: fields.description.trim() || null,
            laborCents: parseMoneyToCents(fields.labor),
            marginPercent: Number(fields.margin),
            active: fields.active,
            recipe: toRecipe(fields.recipe),
          }),
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["service", serviceId] }),
          queryClient.invalidateQueries({ queryKey: ["services"] }),
          queryClient.invalidateQueries({ queryKey: ["costing", serviceId] }),
        ]);
        navigate(`/services/${serviceId}`);
      }}
    />
  );
}

function toRecipe(rows: RecipeRow[]) {
  return rows.map((row) => ({ supplyId: row.supplyId, quantity: parseQuantity(row.quantity) ?? 0 }));
}
