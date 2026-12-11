import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { costCents, profitCents, salePriceCents } from "@bikzen/shared";
import { FieldError } from "../../components/FieldError";
import { formatMoney, parseMoneyToCents } from "./money";

interface SupplyOption {
  id: string;
  name: string;
  unit: "unit" | "cm";
  unitCostCents: number;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// Admin-only: the backend rejects service creation for staff.
export function NewServicePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const supplies = useQuery({
    queryKey: ["supplies"],
    queryFn: () => getJson<SupplyOption[]>("/api/supplies"),
  });

  const [name, setName] = useState("");
  const [labor, setLabor] = useState("");
  const [supplyId, setSupplyId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [margin, setMargin] = useState("10");
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; labor?: string; margin?: string; quantity?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const preview = useMemo(() => {
    const laborCents = parseMoneyToCents(labor);
    const marginPercent = Number(margin);
    const supply = (supplies.data ?? []).find((s) => s.id === supplyId);
    const qty = Number(quantity);
    if (laborCents === null || !Number.isInteger(marginPercent) || marginPercent < 0) return null;
    const lines = supply && Number.isInteger(qty) && qty > 0 ? [{ unitCostCents: supply.unitCostCents, quantity: qty }] : [];
    const cost = costCents(laborCents, lines);
    const sale = salePriceCents(cost, marginPercent, null);
    return { sale, profit: profitCents(sale, cost) };
  }, [labor, margin, supplyId, quantity, supplies.data]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const laborCents = parseMoneyToCents(labor);
    const qty = Number(quantity);
    const marginPercent = Number(margin);
    const errors = {
      name: name.trim() === "" ? "El nombre es obligatorio." : undefined,
      labor: laborCents === null ? "Ingresá un monto válido, por ejemplo 25,00." : undefined,
      margin: !Number.isInteger(marginPercent) || marginPercent < 0 ? "El margen debe ser un número entero." : undefined,
      quantity:
        supplyId !== "" && (!Number.isInteger(qty) || qty <= 0) ? "La cantidad debe ser un número entero mayor que cero." : undefined,
    };
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean) || laborCents === null) return;
    setServerError(null);
    setSaving(true);

    const recipe = supplyId === "" ? [] : [{ supplyId, quantity: qty }];
    try {
      await apiJson("/api/services", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), laborCents, marginPercent, priceOverrideCents: null, recipe }),
      });
      await queryClient.invalidateQueries({ queryKey: ["services"] });
      navigate("/catalog");
    } catch (err) {
      setServerError(err instanceof ApiRequestError ? err.message : "No se pudo guardar el servicio.");
      setSaving(false);
    }
  }

  const tone = (invalid: boolean) =>
    invalid ? "border-error focus:border-error focus:ring-error/20" : "";

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface-container-low px-4 py-2">
        <Link
          to="/catalog"
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">Catálogo</span>
        </Link>
      </header>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 px-4 pt-4 pb-36">
        <h1 className="text-headline-lg text-on-surface">Nuevo servicio</h1>

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-sm">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-nombre" className="text-label-lg text-on-surface">
              Nombre
            </label>
            <input
              id="servicio-nombre"
              type="text"
              placeholder="Ej: Service básico"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "servicio-nombre-error" : undefined}
              className={`${FIELD} ${tone(Boolean(fieldErrors.name))}`}
            />
            <FieldError id="servicio-nombre-error" message={fieldErrors.name} />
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
                value={labor}
                onChange={(e) => setLabor(e.target.value)}
                aria-invalid={Boolean(fieldErrors.labor)}
                aria-describedby={fieldErrors.labor ? "servicio-mano-obra-error" : undefined}
                className={`${FIELD} pl-8 ${tone(Boolean(fieldErrors.labor))}`}
              />
            </div>
            <FieldError id="servicio-mano-obra-error" message={fieldErrors.labor} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-insumo" className="text-label-lg text-on-surface">
              Insumo
            </label>
            <select
              id="servicio-insumo"
              value={supplyId}
              onChange={(e) => setSupplyId(e.target.value)}
              className={FIELD}
            >
              <option value="">Sin insumo</option>
              {(supplies.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {supplyId !== "" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="servicio-cantidad" className="text-label-lg text-on-surface">
                Cantidad de insumo
              </label>
              <input
                id="servicio-cantidad"
                type="text"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                aria-invalid={Boolean(fieldErrors.quantity)}
                aria-describedby={fieldErrors.quantity ? "servicio-cantidad-error" : undefined}
                className={`${FIELD} ${tone(Boolean(fieldErrors.quantity))}`}
              />
              <FieldError id="servicio-cantidad-error" message={fieldErrors.quantity} />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="servicio-margen" className="text-label-lg text-on-surface">
              Margen (%)
            </label>
            <input
              id="servicio-margen"
              type="text"
              inputMode="numeric"
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
              aria-invalid={Boolean(fieldErrors.margin)}
              aria-describedby={fieldErrors.margin ? "servicio-margen-error" : undefined}
              className={`${FIELD} ${tone(Boolean(fieldErrors.margin))}`}
            />
            <FieldError id="servicio-margen-error" message={fieldErrors.margin} />
          </div>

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

        <div className="fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm">
          <button
            type="submit"
            disabled={saving}
            className="flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-on-primary shadow-sm transition-all duration-150 hover:bg-primary active:scale-[0.98] disabled:opacity-50"
          >
            Guardar servicio
          </button>
        </div>
      </form>
    </>
  );
}
