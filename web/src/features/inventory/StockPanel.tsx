import { ChipFilter } from "../../components/ChipFilter";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api";
import { BrandHeader } from "../../components/BrandHeader";
import { LoadingState } from "../../components/LoadingState";
import { stockLabel, type SupplyUnit } from "../../lib/units";

interface SupplyStock {
  id: string;
  name: string;
  unit: SupplyUnit;
  unitCostCents: number;
  stockQuantity: number;
  minStockQuantity?: number | null;
  bikesPerUnit?: number | null;
}

type StockStatus = "all" | "in" | "low" | "out";

// Without a minimum a supply never counts as low.
const isLow = (supply: SupplyStock) => supply.minStockQuantity != null && supply.stockQuantity <= supply.minStockQuantity;

const FIELD =
  "min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// Same empty-state card used by Catálogo and Clientes.
function EmptyNotice({ icon, message }: { icon: string; message: string }) {
  return (
    <section className="flex flex-col items-center justify-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant">
        <span className="material-symbols-outlined" aria-hidden="true">{icon}</span>
      </div>
      <p className="text-body-md font-medium text-on-surface-variant">{message}</p>
    </section>
  );
}

// Lists only: purchases and adjustments are registered from each supply's detail drawer.
export function StockPanel() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StockStatus>("all");

  const supplies = useQuery({
    queryKey: ["supplies"],
    queryFn: () => getJson<SupplyStock[]>("/api/supplies"),
  });

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (supplies.data ?? []).filter((supply) => {
      if (term !== "" && !supply.name.toLowerCase().includes(term)) return false;
      if (status === "in") return supply.stockQuantity > 0;
      if (status === "low") return isLow(supply);
      if (status === "out") return supply.stockQuantity <= 0;
      return true;
    });
  }, [supplies.data, search, status]);

  return (
    <>
      <BrandHeader />

      <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Stock</h1>

          <Link
            to="/stock/new"
            className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99] lg:px-6"
          >
            Nuevo insumo
          </Link>
        </div>

        {supplies.isPending && <LoadingState rows={3} />}
        {supplies.isError && (
          <p className="text-error" role="alert">
            No se pudo cargar el stock.
          </p>
        )}

        {supplies.isSuccess && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:items-end">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="buscar-insumo" className="text-label-lg text-on-surface-variant">
                  Buscar insumo
                </label>
                <input
                  id="buscar-insumo"
                  type="search"
                  className={FIELD}
                  placeholder="Nombre del insumo"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <ChipFilter
                label="Estado de stock"
                value={status}
                onChange={setStatus}
                options={[
                  { value: "all", label: "Todos" },
                  { value: "in", label: "Con stock" },
                  { value: "low", label: `Poco stock (${supplies.data.filter(isLow).length})` },
                  { value: "out", label: "Agotados" },
                ]}
              />
            </div>

            {supplies.data.length === 0 && (
              <EmptyNotice icon="inventory_2" message="Todavía no hay insumos cargados" />
            )}
            {supplies.data.length > 0 && visible.length === 0 && (
              <EmptyNotice icon="search_off" message="Ningún insumo coincide con los filtros" />
            )}

            <ul className="flex flex-col gap-2.5 lg:grid lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
              {visible.map((supply) => (
                <li key={supply.id}>
                  <Link
                    to={`/stock/${supply.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5 transition-transform active:scale-[0.99]"
                  >
                    <span className="min-w-0 text-body-lg font-medium text-on-surface">{supply.name}</span>
                    <span className="max-w-[60%] text-right text-label-lg font-semibold text-on-surface-variant">
                      {stockLabel(supply)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
