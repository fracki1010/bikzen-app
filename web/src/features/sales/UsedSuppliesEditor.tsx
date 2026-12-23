import { useState } from "react";
import { roundQuantity } from "@bikzen/shared";
import { formatMoney } from "../catalog/money";
import { parseSmallQuantity, quantityLabel, UNITS, type SupplyUnit } from "../../lib/units";

export interface UsableSupply {
  id: string;
  name: string;
  unit: SupplyUnit;
  stockQuantity: number;
  unitCostCents: number;
}

// `text` is what was typed, in the small unit of the supply (ml, g).
export interface UsedSupplyRow {
  supplyId: string;
  text: string;
}

const RESULTS_LIMIT = 5;

const FIELD =
  "h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// Supplies spent doing a quick service. They leave the stock when the sale is charged; the customer does not pay them apart.
// `available` is the stock left after everything else already in the sale.
export function UsedSuppliesEditor({
  supplies,
  rows,
  available,
  onChange,
}: {
  supplies: UsableSupply[];
  rows: UsedSupplyRow[];
  available: (supplyId: string) => number;
  onChange: (rows: UsedSupplyRow[]) => void;
}) {
  const [term, setTerm] = useState("");
  const text = term.trim().toLowerCase();
  const results =
    text === ""
      ? []
      : supplies
          .filter((s) => s.name.toLowerCase().includes(text) && !rows.some((row) => row.supplyId === s.id))
          .slice(0, RESULTS_LIMIT);

  const setText = (supplyId: string, next: string) =>
    onChange(rows.map((row) => (row.supplyId === supplyId ? { ...row, text: next } : row)));

  const items = rows.flatMap((row) => {
    const supply = supplies.find((s) => s.id === row.supplyId);
    if (!supply) return [];
    const quantity = parseSmallQuantity(row.text, supply.unit);
    return [{ row, supply, quantity, costCents: Math.round((quantity ?? 0) * supply.unitCostCents), left: roundQuantity(available(supply.id) - (quantity ?? 0)) }];
  });

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1.5 text-label-lg text-on-surface">Insumos usados (opcional)</legend>
      <p className="text-body-sm text-on-surface-variant">Se descuentan del stock al cobrar. No se suman al precio.</p>
      <input
        type="search"
        aria-label="Buscar insumo usado"
        placeholder="Buscar insumo"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        // Enter would submit the service that is still being filled in.
        onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        className={FIELD}
      />
      {text !== "" && results.length === 0 && (
        <p className="text-body-sm text-on-surface-variant">Sin resultados para la búsqueda.</p>
      )}
      {results.length > 0 && (
        <ul aria-label="Insumos encontrados" className="flex flex-col gap-2">
          {results.map((supply) => {
            const stock = available(supply.id);
            return (
              <li key={supply.id}>
                <button
                  type="button"
                  disabled={stock <= 0}
                  onClick={() => {
                    onChange([...rows, { supplyId: supply.id, text: "" }]);
                    setTerm("");
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-surface-container-lowest px-3.5 py-2 text-left ring-1 ring-outline-variant/40 disabled:opacity-60"
                >
                  <span className="min-w-0 truncate text-body-lg text-on-surface">{supply.name}</span>
                  <span className="shrink-0 text-body-sm text-on-surface-variant">
                    {stock <= 0 ? "Sin stock" : quantityLabel(stock, supply.unit)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 0 && (
        <ul aria-label="Insumos usados en el servicio" className="flex flex-col gap-3">
          {items.map(({ row, supply, quantity, costCents, left }) => {
            const { small, perUnit, quick } = UNITS[supply.unit];
            const problem =
              row.text.trim() !== "" && quantity === null
                ? `Ingresá una cantidad mayor a cero${perUnit > 1 ? `, en ${small} enteros` : ""}.`
                : left < 0
                  ? `Stock insuficiente: quedan ${quantityLabel(available(supply.id), supply.unit)}`
                  : null;
            const problemId = `usado-${supply.id}-error`;
            return (
              <li key={supply.id} className="flex flex-col gap-2 rounded-xl bg-surface-container p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-body-lg font-semibold text-on-surface">{supply.name}</span>
                  <button
                    type="button"
                    aria-label={`Quitar insumo ${supply.name}`}
                    onClick={() => onChange(rows.filter((other) => other.supplyId !== supply.id))}
                    className="min-h-11 shrink-0 rounded-full px-3 text-label-lg font-medium text-on-surface-variant hover:text-error"
                  >
                    Quitar
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Cantidad usada de ${supply.name} en ${small}`}
                    aria-invalid={problem !== null}
                    aria-describedby={problem ? problemId : undefined}
                    value={row.text}
                    onChange={(event) => setText(supply.id, event.target.value)}
                    className={`${FIELD} max-w-24`}
                  />
                  <span className="text-body-md text-on-surface-variant">{small}</span>
                  {quick.map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      aria-label={`${option.label} ${small} de ${supply.name}`}
                      aria-pressed={row.text === option.text}
                      onClick={() => setText(supply.id, option.text)}
                      className="min-h-11 min-w-11 rounded-full bg-surface-container-lowest px-3 text-label-lg font-semibold text-on-surface ring-1 ring-outline-variant/40 aria-pressed:bg-primary-container aria-pressed:text-on-primary-container"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {problem ? (
                  <p id={problemId} className="text-body-sm text-error">
                    {problem}
                  </p>
                ) : (
                  <p className="text-body-sm text-on-surface-variant">
                    {quantity === null && "Falta la cantidad. "}
                    Quedan {quantityLabel(left, supply.unit)} · Costo {formatMoney(costCents)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 1 && (
        <p className="text-body-md font-semibold text-on-surface">Costo de insumos: {formatMoney(items.reduce((sum, item) => sum + item.costCents, 0))}</p>
      )}
    </fieldset>
  );
}
