import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiJson } from "../../lib/api";
import { FieldError } from "../../components/FieldError";
import { parseQuantity, toInputQuantity } from "../../lib/quantity";
import { UNITS, type SupplyUnit } from "../../lib/units";

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const MAX_BIKES = 1000;

export interface SettingsText {
  minStock: string;
  bikes: string;
}

export interface SupplySettings {
  minStockQuantity: number | null;
  bikesPerUnit: number | null;
}

export type SettingsErrors = { minStock?: string; bikes?: string };

// Both are optional: empty means null.
export function parseSettings(text: SettingsText, unit: SupplyUnit): { values: SupplySettings; errors: SettingsErrors } {
  const minStockQuantity = text.minStock.trim() === "" ? null : parseQuantity(text.minStock);
  const hasBikes = unit === "unit" && text.bikes.trim() !== "";
  const bikes = Number(text.bikes.trim());
  return {
    values: { minStockQuantity, bikesPerUnit: hasBikes ? bikes : null },
    errors: {
      minStock:
        text.minStock.trim() !== "" && (minStockQuantity === null || minStockQuantity < 0)
          ? "Ingresá un número desde 0, con hasta tres decimales."
          : undefined,
      bikes: hasBikes && !(Number.isInteger(bikes) && bikes >= 1 && bikes <= MAX_BIKES) ? `Ingresá un número entero, de 1 a ${MAX_BIKES}.` : undefined,
    },
  };
}

export function SettingsFields({
  unit,
  text,
  errors,
  onChange,
}: {
  unit: SupplyUnit;
  text: SettingsText;
  errors: SettingsErrors;
  onChange: (text: SettingsText) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="insumo-minimo" className="text-label-lg text-on-surface">
          Stock mínimo{unit !== "unit" && ` (en ${UNITS[unit].many})`} (opcional)
        </label>
        <input
          id="insumo-minimo"
          type="text"
          inputMode="decimal"
          placeholder="Vacío: no figura en Poco stock"
          value={text.minStock}
          onChange={(e) => onChange({ ...text, minStock: e.target.value })}
          aria-invalid={Boolean(errors.minStock)}
          aria-describedby={errors.minStock ? "insumo-minimo-error" : undefined}
          className={FIELD}
        />
        <FieldError id="insumo-minimo-error" message={errors.minStock} />
      </div>
      {unit === "unit" && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="insumo-rinde" className="text-label-lg text-on-surface">
            ¿Para cuántas bicis rinde una unidad? (opcional)
          </label>
          <input
            id="insumo-rinde"
            type="text"
            inputMode="numeric"
            placeholder="Ej: 40"
            value={text.bikes}
            onChange={(e) => onChange({ ...text, bikes: e.target.value })}
            aria-invalid={Boolean(errors.bikes)}
            aria-describedby={errors.bikes ? "insumo-rinde-error" : undefined}
            className={FIELD}
          />
          <FieldError id="insumo-rinde-error" message={errors.bikes} />
        </div>
      )}
    </>
  );
}

// Edits both on an existing supply.
export function SupplySettingsForm({
  supplyId,
  unit,
  initial,
  onSaved,
}: {
  supplyId: string;
  unit: SupplyUnit;
  initial: Partial<SupplySettings>;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState<SettingsText>({
    minStock: initial.minStockQuantity == null ? "" : toInputQuantity(initial.minStockQuantity),
    bikes: initial.bikesPerUnit == null ? "" : String(initial.bikesPerUnit),
  });
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = parseSettings(text, unit);
    setErrors(parsed.errors);
    setFailed(false);
    if (parsed.errors.minStock || parsed.errors.bikes) return;
    setSaving(true);
    try {
      await apiJson(`/api/supplies/${supplyId}`, { method: "PATCH", body: JSON.stringify(parsed.values) });
      await queryClient.invalidateQueries({ queryKey: ["supply", supplyId] });
      await queryClient.invalidateQueries({ queryKey: ["supplies"] });
      onSaved("Datos de stock guardados.");
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Datos de stock" className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-card">
      <SettingsFields unit={unit} text={text} errors={errors} onChange={setText} />
      {failed && (
        <p role="alert" className="text-body-sm text-error">
          No se pudieron guardar los datos de stock.
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="min-h-11 rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-[0.98] disabled:opacity-50 sm:self-end"
      >
        Guardar
      </button>
    </form>
  );
}
