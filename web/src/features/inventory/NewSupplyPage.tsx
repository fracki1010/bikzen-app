import { UNITS, type SupplyUnit } from "../../lib/units";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { apiJson, ApiRequestError } from "../../lib/api";
import { FieldError } from "../../components/FieldError";
import { parseMoneyToCents } from "../catalog/money";
import { parseQuantity } from "../../lib/quantity";

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// Admin-only: the backend rejects supply creation for staff.
export function NewSupplyPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [unit, setUnit] = useState<SupplyUnit>("unit");
  const [unitCost, setUnitCost] = useState("");
  const [stock, setStock] = useState("0");
  const [salePrice, setSalePrice] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; unitCost?: string; stock?: string; salePrice?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const unitCostCents = parseMoneyToCents(unitCost);
    const stockQuantity = parseQuantity(stock);
    // Empty means "not sold at the counter"; anything else must be a valid amount.
    const salePriceCents = salePrice.trim() === "" ? null : parseMoneyToCents(salePrice);
    const errors = {
      name: name.trim() === "" ? "El nombre es obligatorio." : undefined,
      unitCost: unitCostCents === null ? "Ingresá un monto válido, por ejemplo 1,50." : undefined,
      stock: stockQuantity === null || stockQuantity < 0 ? "El stock inicial debe ser un número, con hasta tres decimales." : undefined,
      salePrice: salePriceCents === null && salePrice.trim() !== "" ? "Ingresá un precio válido, por ejemplo 4,50." : undefined,
    };
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean) || unitCostCents === null) return;
    setServerError(null);
    setSaving(true);

    try {
      await apiJson("/api/supplies", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), unit, unitCostCents, stockQuantity, salePriceCents }),
      });
      await queryClient.invalidateQueries({ queryKey: ["supplies"] });
      navigate("/stock");
    } catch (err) {
      setServerError(err instanceof ApiRequestError ? err.message : "No se pudo guardar el insumo.");
      setSaving(false);
    }
  }

  const tone = (invalid: boolean) => (invalid ? "border-error focus:border-error focus:ring-error/20" : "");

  return (
    <>
      <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
        <Link
          to="/stock"
          className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
          <span className="text-headline-sm font-bold tracking-tight">Stock</span>
        </Link>
      </header>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 px-4 pt-4 pb-36">
        <h1 className="text-headline-lg text-on-surface">Nuevo insumo</h1>

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="insumo-nombre" className="text-label-lg text-on-surface">
              Nombre
            </label>
            <input
              id="insumo-nombre"
              type="text"
              placeholder="Ej: Pastilla de freno"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "insumo-nombre-error" : undefined}
              className={`${FIELD} ${tone(Boolean(fieldErrors.name))}`}
            />
            <FieldError id="insumo-nombre-error" message={fieldErrors.name} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="insumo-unidad" className="text-label-lg text-on-surface">
              Unidad
            </label>
            <select
              id="insumo-unidad"
              value={unit}
              onChange={(e) => setUnit(e.target.value as SupplyUnit)}
              className={FIELD}
            >
              {Object.entries(UNITS).map(([value, { option }]) => (
                <option key={value} value={value}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="insumo-costo" className="text-label-lg text-on-surface">
              {unit === "unit" ? "Costo unitario" : `Costo por ${UNITS[unit].one}`}
            </label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3.5 text-body-lg text-on-surface-variant">$</span>
              <input
                id="insumo-costo"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                aria-invalid={Boolean(fieldErrors.unitCost)}
                aria-describedby={fieldErrors.unitCost ? "insumo-costo-error" : undefined}
                className={`${FIELD} pl-8 ${tone(Boolean(fieldErrors.unitCost))}`}
              />
            </div>
            <FieldError id="insumo-costo-error" message={fieldErrors.unitCost} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="insumo-stock" className="text-label-lg text-on-surface">
              Stock inicial{unit !== "unit" && ` (en ${UNITS[unit].many})`}
            </label>
            <input
              id="insumo-stock"
              type="text"
              inputMode="decimal"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              aria-invalid={Boolean(fieldErrors.stock)}
              aria-describedby={fieldErrors.stock ? "insumo-stock-error" : undefined}
              className={`${FIELD} ${tone(Boolean(fieldErrors.stock))}`}
            />
            <FieldError id="insumo-stock-error" message={fieldErrors.stock} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="insumo-precio-venta-alta" className="text-label-lg text-on-surface">
              Precio de venta{unit !== "unit" && ` por ${UNITS[unit].one}`} (opcional)
            </label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3.5 text-body-lg text-on-surface-variant">$</span>
              <input
                id="insumo-precio-venta-alta"
                type="text"
                inputMode="decimal"
                placeholder="Vacío: no se vende en el puesto"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                aria-invalid={Boolean(fieldErrors.salePrice)}
                aria-describedby={fieldErrors.salePrice ? "insumo-precio-venta-alta-error" : undefined}
                className={`${FIELD} pl-8 ${tone(Boolean(fieldErrors.salePrice))}`}
              />
            </div>
            <FieldError id="insumo-precio-venta-alta-error" message={fieldErrors.salePrice} />
          </div>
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
            Guardar insumo
          </button>
        </div>
      </form>
    </>
  );
}
