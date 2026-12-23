import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { LoadingState } from "../../components/LoadingState";
import { Drawer } from "../../components/Drawer";
import { AdjustForm, PurchaseForm } from "./SupplyMovementForms";
import { formatQuantity } from "../../lib/quantity";
import { quantityLabel, stockLabel, UNITS, type SupplyUnit } from "../../lib/units";
import { formatMoney } from "../catalog/money";
import { SupplySettingsForm } from "./SupplySettings";
import { SalePriceForm } from "../sales/SalePriceForm";

interface SupplyDetailData {
  id: string;
  name: string;
  unit: SupplyUnit;
  stockQuantity: number;
  unitCostCents: number;
  salePriceCents: number | null;
  minStockQuantity?: number | null;
  bikesPerUnit?: number | null;
}

interface Movement {
  id: string;
  type: "purchase" | "consumption" | "adjustment" | "sale" | "sale_cancelled";
  quantity: number;
  reason?: "count" | "breakage" | "expiry" | "other";
  createdAt: string;
}

interface SupplyUsage {
  rows: {
    movementId: string;
    date: string | null;
    bikeId: string | null;
    brand: string | null;
    model: string | null;
    identifier: string | null;
    serviceName: string | null;
    quantity: number;
  }[];
  bikeCount: number;
  totalQuantity: number;
}

type DrawerKind = "purchase" | "adjust" | null;

const TYPE_LABELS: Record<Movement["type"], string> = {
  purchase: "Compra",
  consumption: "Consumo",
  adjustment: "Ajuste",
  sale: "Venta",
  sale_cancelled: "Venta anulada",
};

const REASON_LABELS: Record<NonNullable<Movement["reason"]>, string> = {
  count: "Conteo de stock",
  breakage: "Rotura",
  expiry: "Vencido",
  other: "Otro",
};

const DRAWER_TITLES: Record<Exclude<DrawerKind, null>, string> = {
  purchase: "Registrar compra",
  adjust: "Registrar ajuste",
};

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// Admin-only: the route guard in App keeps staff away from this screen.
export function SupplyDetail() {
  const { supplyId = "" } = useParams();
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const onSaved = useCallback((message: string) => {
    setDrawer(null);
    setNotice(message);
  }, []);

  // The confirmation is short-lived: it tells the user the save worked, then steps aside.
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const supply = useQuery({
    queryKey: ["supply", supplyId],
    queryFn: () => getJson<SupplyDetailData>(`/api/supplies/${supplyId}`),
  });

  const usage = useQuery({
    queryKey: ["supplyUsage", supplyId],
    queryFn: () => getJson<SupplyUsage>(`/api/supplies/${supplyId}/usage`),
  });

  const movements = useQuery({
    queryKey: ["supplyMovements", supplyId],
    queryFn: () => getJson<Movement[]>(`/api/supplies/${supplyId}/movements`),
  });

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

      {supply.isPending && (
        <div className="px-4 pt-4">
          <LoadingState rows={2} />
        </div>
      )}
      {supply.isError && (
        <p className="p-4 text-error" role="alert">
          No se pudo cargar el insumo.
        </p>
      )}

      {supply.isSuccess && (
        <div className="flex flex-col gap-5 px-4 pt-4 pb-6">
          {notice && (
            <p role="status" className="rounded-xl bg-primary-container px-4 py-3 text-label-lg font-semibold text-on-primary">
              {notice}
            </p>
          )}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
          <section className="flex flex-col gap-1 rounded-xl bg-surface-container-lowest p-5 shadow-card">
            <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">{supply.data.name}</h1>
            <p className="text-headline-sm font-semibold text-on-surface">
              {stockLabel(supply.data)}
            </p>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setDrawer("purchase")}
              className="flex min-h-11 items-center justify-center rounded-xl bg-primary-container text-label-lg font-semibold text-on-primary transition-transform active:scale-[0.99]"
            >
              Registrar compra
            </button>
            <button
              type="button"
              onClick={() => setDrawer("adjust")}
              className="flex min-h-11 items-center justify-center rounded-xl border border-primary text-label-lg font-semibold text-primary transition-transform active:scale-[0.99]"
            >
              Registrar ajuste
            </button>
          </div>

          {supply.data && (
            <SalePriceForm supplyId={supplyId} unit={supply.data.unit} salePriceCents={supply.data.salePriceCents} onSaved={onSaved} />
          )}

          <SupplySettingsForm supplyId={supplyId} unit={supply.data.unit} initial={supply.data} onSaved={onSaved} />

          <section className="flex flex-col gap-3">
            <h2 className="text-headline-sm font-semibold text-on-surface">Usado en</h2>
            {usage.isPending && <LoadingState rows={2} />}
            {usage.isError && (
              <p className="text-body-md text-error" role="alert">
                No se pudo cargar el uso de este insumo.
              </p>
            )}
            {usage.isSuccess && usage.data.rows.length === 0 && (
              <p className="text-body-md text-on-surface-variant">Todavía no se usó en ningún trabajo.</p>
            )}
            {usage.isSuccess && usage.data.rows.length > 0 && (
              <>
                <p className="text-body-md text-on-surface-variant">
                  {usage.data.bikeCount} {usage.data.bikeCount === 1 ? "bicicleta" : "bicicletas"} ·{" "}
                  {quantityLabel(usage.data.totalQuantity, supply.data.unit)} en total
                </p>
                <ul aria-label="Uso por trabajo" className="flex flex-col gap-2.5">
                  {usage.data.rows.map((row) => (
                    <li
                      key={row.movementId}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-body-lg font-medium text-on-surface">
                          {row.serviceName ?? "Servicio sin registrar"}
                        </span>
                        <span className="truncate text-body-sm text-on-surface-variant">
                          {[row.brand, row.model].filter(Boolean).join(" ")}
                          {row.identifier ? ` · Cuadro #${row.identifier}` : ""}
                          {row.date ? ` · ${new Date(`${row.date}T00:00:00`).toLocaleDateString("es-AR")}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-label-lg font-semibold text-on-surface">
                        {quantityLabel(row.quantity, supply.data.unit)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-headline-sm font-semibold text-on-surface">Movimientos</h2>
            {movements.isPending && <LoadingState rows={2} />}
            {movements.isSuccess && movements.data.length === 0 && (
              <p className="text-body-md text-on-surface-variant">Todavía no hay movimientos.</p>
            )}
            {movements.isSuccess && (
              <ul aria-label="Movimientos" className="flex flex-col gap-2.5">
                {movements.data.map((movement) => (
                  <li
                    key={movement.id}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3"
                  >
                    <span className="flex flex-col">
                      <span className="text-body-lg font-medium text-on-surface">{TYPE_LABELS[movement.type]}</span>
                      <span className="text-body-sm text-on-surface-variant">
                        {new Date(movement.createdAt).toLocaleDateString("es-AR")}
                        {movement.reason && ` · ${REASON_LABELS[movement.reason]}`}
                      </span>
                    </span>
                    <span
                      className={`text-label-lg font-semibold ${movement.quantity < 0 ? "text-error" : "text-primary"}`}
                    >
                      {movement.quantity > 0 ? `+${formatQuantity(movement.quantity)}` : formatQuantity(movement.quantity)}
                      {supply.data.unit !== "unit" && ` ${UNITS[supply.data.unit].short}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </div>

          <section className="hidden flex-col gap-2 rounded-xl bg-surface-container-lowest p-5 shadow-card lg:sticky lg:top-6 lg:flex">
            <h2 className="text-label-lg font-semibold text-on-surface-variant">Resumen</h2>
            <dl className="flex flex-col gap-2 text-body-md">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-on-surface-variant">{supply.data.unit === "unit" ? "Costo unitario" : `Costo por ${UNITS[supply.data.unit].one}`}</dt>
                <dd className="font-semibold text-on-surface">{formatMoney(supply.data.unitCostCents)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-on-surface-variant">Valor total en stock</dt>
                <dd className="font-semibold text-on-surface">
                  {formatMoney(Math.round(supply.data.stockQuantity * supply.data.unitCostCents))}
                </dd>
              </div>
            </dl>
          </section>
          </div>
        </div>
      )}

      <Drawer open={drawer !== null} title={drawer ? DRAWER_TITLES[drawer] : ""} onClose={closeDrawer}>
        {drawer === "purchase" && <PurchaseForm supplyId={supplyId} unit={supply.data?.unit} onSaved={onSaved} />}
        {drawer === "adjust" && <AdjustForm supplyId={supplyId} unit={supply.data?.unit} onSaved={onSaved} />}
      </Drawer>
    </>
  );
}
