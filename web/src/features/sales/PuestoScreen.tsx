import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { roundQuantity } from "@bikzen/shared";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { Drawer } from "../../components/Drawer";
import { formatMoney, parseMoneyToCents, toInputMoney } from "../catalog/money";
import { CustomerDebts } from "./CustomerDebts";
import { parseQuantity, formatQuantity, toInputQuantity } from "../../lib/quantity";
import { parseSmallQuantity, smallQuantityLabel, stockLabel, UNITS } from "../../lib/units";
import { LoadingState } from "../../components/LoadingState";
import { CustomerPicker, type PickerCustomer } from "./CustomerPicker";
import { JobChargePanel } from "./JobChargePanel";
import { SplitPaymentEditor } from "./SplitPaymentEditor";
import { UsedSuppliesEditor, type UsableSupply, type UsedSupplyRow } from "./UsedSuppliesEditor";
import { splitState, type PaymentRow } from "./splitPayments";

interface SupplyForSale extends UsableSupply {
  salePriceCents: number | null;
  bikesPerUnit?: number | null;
}

interface CatalogService {
  id: string;
  name: string;
  salePriceCents: number;
}

// A quick service sold at the counter. It adds its price to the sale; the supplies it used only leave the stock.
interface ServiceDraft {
  key: string;
  description: string;
  unitPriceCents: number;
  bikeId?: string;
  supplies: { supplyId: string; quantity: number }[];
}

const SERVICE_FIELD =
  "h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

type PaymentMethod = "cash" | "transfer" | "mercadopago" | "check" | "other" | "account";

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; icon: string }[] = [
  { value: "cash", label: "Efectivo", icon: "payments" },
  { value: "transfer", label: "Transferencia", icon: "account_balance" },
  { value: "mercadopago", label: "Mercado Pago", icon: "qr_code_2" },
  { value: "check", label: "Cheque", icon: "request_quote" },
  { value: "other", label: "Otro", icon: "more_horiz" },
  { value: "account", label: "A cuenta", icon: "receipt_long" },
];

// shortcut: search runs over the supplies loaded in memory; past a few hundred supplies, query the server by name.
const SEARCH_LIMIT = 20;

// Lowercase and without accents: "camara" finds "Cámara".
const searchable = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

const CARD =
  "flex flex-col gap-4 rounded-2xl bg-surface-container-lowest p-5 shadow-sm ring-1 ring-outline-variant/30 lg:gap-3 lg:p-4";

// Same width as Tailwind's lg. Keyboard shortcuts and the starting list are for the desktop counter only.
const isDesktop = () => window.matchMedia?.("(min-width: 64rem)").matches ?? false;
const ICON_BUTTON =
  "flex size-10 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-surface-container-high active:scale-95 disabled:opacity-40";

// Fixed above the bottom navigation on phones: the cart total is visible while searching.
function CartTotalBar({ count, totalCents }: { count: number; totalCents: number }) {
  return (
    <div
      aria-label="Total del carrito"
      role="region"
      className="fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-surface-container-lowest/95 px-4 py-3 shadow-float ring-1 ring-outline-variant/30 backdrop-blur-md lg:hidden"
    >
      <div className="flex min-w-0 flex-col">
        <span className="text-label-md text-on-surface-variant">{count === 1 ? "1 producto" : `${count} productos`}</span>
        <span className="text-headline-sm font-bold text-on-surface">{formatMoney(totalCents)}</span>
      </div>
      <button
        type="button"
        onClick={() => document.getElementById("cobro")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        className="min-h-11 shrink-0 rounded-xl bg-primary-container px-5 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-95"
      >
        Ir a cobrar
      </button>
    </div>
  );
}

// Admin-only counter: search a supply, add it to the sale, set the quantity, pick the customer, charge.
// The backend checks stock and writes the sale.
export function PuestoScreen() {
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const [browsing] = useState(isDesktop);
  const searchRef = useRef<HTMLInputElement>(null);
  // Desktop only: after a service or a charge, the next product can be typed right away.
  const backToSearch = () => {
    if (isDesktop()) searchRef.current?.focus();
  };
  const [cart, setCart] = useState<Record<string, string>>({});
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [customer, setCustomer] = useState<PickerCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ totalCents: number; debtOnly: boolean } | null>(null);
  const [mode, setMode] = useState<"sale" | "job">("sale");
  // Split payment: the same total paid in several methods. Off by default; one method covers the sale.
  const [splitting, setSplitting] = useState(false);
  const [services, setServices] = useState<ServiceDraft[]>([]);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceDescription, setServiceDescription] = useState("");
  const [servicePrice, setServicePrice] = useState("");
  const [serviceBikeId, setServiceBikeId] = useState("");
  const [serviceSupplies, setServiceSupplies] = useState<UsedSupplyRow[]>([]);
  // The form holds a catalog service: closing it without adding leaves nothing behind for the next quick service.
  const [servicePicked, setServicePicked] = useState(false);
  const [showDebts, setShowDebts] = useState(false);
  // Debt of the chosen customer added to this charge (cents). Charged together with the cart, in the same sale.
  const [debtCents, setDebtCents] = useState(0);
  // The bikes of the chosen customer; the service can be done on one of them.
  const customerBikes = useQuery({
    queryKey: ["customerBikes", customer?.id],
    queryFn: () =>
      apiJson<{ id: string; brand: string; model: string }[]>(`/api/customers/${customer?.id}/bikes`),
    enabled: customer !== null,
  });
  const [rows, setRows] = useState<PaymentRow[]>([]);

  const supplies = useQuery({
    queryKey: ["supplies"],
    queryFn: () => apiJson<SupplyForSale[]>("/api/supplies"),
  });
  // Only supplies with a sale price are sold; any of them can be used in a service.
  const forSale = useMemo(() => (supplies.data ?? []).filter((s) => s.salePriceCents !== null), [supplies.data]);

  const catalog = useQuery({
    queryKey: ["services"],
    queryFn: () => apiJson<CatalogService[]>("/api/services"),
  });

  // Nothing is charged without an open cash session: the API refuses it, and the counter says so first.
  const cash = useQuery({
    queryKey: ["cashCurrent"],
    queryFn: () => apiJson<{ session: { id: string } } | null>("/api/cash/current"),
  });
  const cashClosed = cash.isSuccess && cash.data === null;

  const byId = useMemo(() => new Map((supplies.data ?? []).map((s) => [s.id, s])), [supplies.data]);

  const results = useMemo(() => {
    const text = searchable(term);
    if (text === "" && !browsing) return [];
    return forSale.filter((s) => searchable(s.name).includes(text)).slice(0, SEARCH_LIMIT);
  }, [forSale, term, browsing]);
  const serviceResults = useMemo(() => {
    const text = searchable(term);
    if (text === "" && !browsing) return [];
    return (catalog.data ?? []).filter((s) => searchable(s.name).includes(text)).slice(0, SEARCH_LIMIT);
  }, [catalog.data, term, browsing]);

  // Every product in the cart is shown, even with an unusable quantity; only valid lines are charged.
  const cartLines = useMemo(() => {
    return Object.entries(cart).flatMap(([id, text]) => {
      const supply = byId.get(id);
      return supply ? [{ supply, text, quantity: parseQuantity(text) }] : [];
    });
  }, [cart, byId]);

  const lines = useMemo(() => {
    return cartLines.flatMap(({ supply, quantity }) =>
      quantity !== null && quantity > 0
        ? [{ supply, quantity, lineTotalCents: Math.round((supply.salePriceCents ?? 0) * quantity) }]
        : [],
    );
  }, [cartLines]);

  const cartCount = cartLines.length + services.length;
  const totalCents =
    lines.reduce((sum, line) => sum + line.lineTotalCents, 0) +
    services.reduce((sum, service) => sum + service.unitPriceCents, 0);

  const chargeTotalCents = totalCents + debtCents;
  const split = splitting ? splitState(rows, chargeTotalCents) : null;
  // Any "account" part (single or split) needs a customer before charging.
  const needsCustomer = splitting ? rows.some((row) => row.method === "account") : payment === "account";
  const debtOnAccount = debtCents > 0 && needsCustomer;
  // A debt with nothing else in the cart is a customer payment, not a sale.
  const debtOnly = debtCents > 0 && cartCount === 0;

  async function chargeError(response: Response, fallback: string): Promise<ApiRequestError> {
    const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (body?.code === "INSUFFICIENT_STOCK" && services.some((service) => service.supplies.length > 0)) {
      void queryClient.invalidateQueries({ queryKey: ["supplies"] });
      return new ApiRequestError(response.status, body.code, "El stock no alcanza para esta venta. Revisá las cantidades y los insumos usados.");
    }
    if (body?.code !== "DEBT_ALREADY_PAID") return new ApiRequestError(response.status, "UNKNOWN", body?.message ?? fallback);
    // The debt in the cart is out of date: only the debt is taken out, and the debts are read again.
    setDebtCents(0);
    for (const key of ["customerBalance", "customerBalances", "customerDebts"]) void queryClient.invalidateQueries({ queryKey: [key] });
    return new ApiRequestError(response.status, body.code, "El cliente debe menos que ese monto. Revisá su saldo.");
  }

  const sell = useMutation({
    mutationFn: async () => {
      if (debtOnly) {
        const response = await apiFetch(`/api/customers/${customer?.id}/payments`, {
          method: "POST",
          body: JSON.stringify({ payments: split?.parts ?? [{ method: payment, amountCents: debtCents }], origin: "counter" }),
        });
        if (!response.ok) throw await chargeError(response, "No se pudo registrar el cobro de la deuda.");
        return { totalCents: debtCents, debtOnly };
      }
      const lineBody = [
        ...lines.map((line) => ({ supplyId: line.supply.id, quantity: line.quantity })),
        ...services.map((service) => ({
          kind: "service" as const,
          description: service.description,
          unitPriceCents: service.unitPriceCents,
          bikeId: service.bikeId,
          ...(service.supplies.length > 0 ? { supplies: service.supplies } : {}),
        })),
      ];
      const payBody = split?.parts ? { payments: split.parts } : { paymentMethod: payment };
      const response = await apiFetch("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          ...payBody,
          lines: lineBody,
          // Always sent when chosen: the server checks that a service bike belongs to this customer.
          ...(customer ? { customerId: customer.id } : {}),
          ...(debtCents > 0 ? { debtPaymentCents: debtCents } : {}),
        }),
      });
      if (!response.ok) throw await chargeError(response, "No se pudo registrar la venta.");
      const sale = (await response.json()) as { totalCents: number };
      return { totalCents: sale.totalCents, debtOnly };
    },
    onSuccess: async (result) => {
      setError(null);
      setCart({});
      setServices([]);
      setDebtCents(0);
      setSplitting(false);
      setRows([]);
      setDone(result);
      backToSearch();
      await queryClient.invalidateQueries({ queryKey: ["supplies"] });
      await queryClient.invalidateQueries({ queryKey: ["cashCurrent"] });
      await queryClient.invalidateQueries({ queryKey: ["customerBalance"] });
      await queryClient.invalidateQueries({ queryKey: ["customerBalances"] });
      await queryClient.invalidateQueries({ queryKey: ["customerDebts"] });
      await queryClient.invalidateQueries({ queryKey: ["sales"] });
    },
    onError: (err) => {
      setDone(null);
      setError(err instanceof ApiRequestError ? err.message : "No se pudo registrar la venta.");
    },
  });

  // Stock left to sell, after what the services already in the sale use.
  function availableToSell(supplyId: string): number {
    const used = services.flatMap((service) => service.supplies).filter((item) => item.supplyId === supplyId);
    return roundQuantity((byId.get(supplyId)?.stockQuantity ?? 0) - used.reduce((sum, item) => sum + item.quantity, 0));
  }

  // Stock left for the service being filled in: the products in the sale count too.
  function availableForService(supplyId: string): number {
    return roundQuantity(availableToSell(supplyId) - (lines.find((line) => line.supply.id === supplyId)?.quantity ?? 0));
  }

  // Null while a supply has no usable quantity or not enough stock: the service cannot be added yet.
  function usedSupplies(): ServiceDraft["supplies"] | null {
    const used = serviceSupplies.map(({ supplyId, text }) => {
      const supply = byId.get(supplyId);
      return { supplyId, quantity: (supply && parseSmallQuantity(text, supply.unit)) ?? 0 };
    });
    return used.every((item) => item.quantity > 0 && item.quantity <= availableForService(item.supplyId)) ? used : null;
  }

  const serviceReady = serviceDescription.trim() !== "" && Boolean(parseMoneyToCents(servicePrice)) && usedSupplies() !== null;

  // A catalog service goes through the same form as a quick one, already filled in with its price and its recipe.
  const pickService = useMutation({
    mutationFn: async ({ id }: CatalogService) => {
      const service = await apiJson<CatalogService & { recipe?: { supplyId: string; quantity: number }[] }>(`/api/services/${id}`);
      if (service.recipe?.some((line) => !byId.has(line.supplyId))) {
        // Without the supply its stock would not go down: say it instead of selling. A fresh list may have it.
        void queryClient.invalidateQueries({ queryKey: ["supplies"] });
        throw new Error("Recipe supply not in the list");
      }
      return service;
    },
    onSuccess: (service) => {
      // A recipe can name the same supply twice; the sale takes each supply once.
      const used = new Map<string, number>();
      for (const { supplyId, quantity } of service.recipe ?? []) used.set(supplyId, roundQuantity((used.get(supplyId) ?? 0) + quantity));
      setDone(null);
      setServiceDescription(service.name);
      setServicePrice(toInputMoney(service.salePriceCents));
      setServiceBikeId("");
      setServiceSupplies(
        [...used].map(([supplyId, quantity]) => ({
          supplyId,
          text: toInputQuantity(roundQuantity(quantity * UNITS[byId.get(supplyId)?.unit ?? "unit"].perUnit)),
        })),
      );
      setServicePicked(true);
      setServiceOpen(true);
    },
  });

  function clearService() {
    setServiceDescription("");
    setServicePrice("");
    setServiceBikeId("");
    setServiceSupplies([]);
    setServicePicked(false);
    setServiceOpen(false);
    backToSearch();
  }

  function closeService() {
    if (servicePicked) clearService();
    else {
      setServiceOpen(false);
      backToSearch();
    }
  }

  function addService() {
    const unitPriceCents = parseMoneyToCents(servicePrice);
    const used = usedSupplies();
    if (serviceDescription.trim() === "" || !unitPriceCents || !used) return;
    setDone(null);
    setServices((current) => [
      ...current,
      {
        key: `${Date.now()}-${current.length}`,
        description: serviceDescription.trim(),
        unitPriceCents,
        bikeId: serviceBikeId || undefined,
        supplies: used,
      },
    ]);
    clearService();
  }

  function removeService(key: string) {
    setServices((current) => current.filter((service) => service.key !== key));
  }

  function addSupply(id: string) {
    setDone(null);
    setCart((current) => ({ ...current, [id]: current[id] || "1" }));
  }

  // Enter in the search does what the first enabled "Agregar" does. It waits for both lists, so the first is really the first.
  function addFirstResult() {
    if (!isDesktop() || searchable(term) === "" || serviceOpen || !supplies.data || catalog.isPending || pickService.isPending) return;
    const service = serviceResults[0];
    const supply = results.find((s) => s.stockQuantity > 0);
    if (service) pickService.mutate(service);
    else if (supply) addSupply(supply.id);
  }

  function setQuantity(id: string, text: string) {
    setDone(null);
    setCart((current) => ({ ...current, [id]: text }));
  }

  function step(id: string, delta: number) {
    const current = parseQuantity(cart[id] ?? "") ?? 0;
    setQuantity(id, toInputQuantity(Math.max(1, roundQuantity(current + delta))));
  }

  function removeSupply(id: string) {
    setDone(null);
    setCart((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  // Only valid lines and services are charged; invalid quantities stay visible in the cart but count for nothing.
  const chargeDisabled =
    cashClosed || debtOnAccount || (lines.length + services.length === 0 && !debtOnly) || sell.isPending || (splitting ? split?.parts == null : false) || (needsCustomer && !customer);

  function toggleSplitting() {
    if (splitting) {
      setSplitting(false);
      return;
    }
    const other = PAYMENT_OPTIONS.find((option) => option.value !== payment)?.value ?? "cash";
    setRows([
      { method: payment, amount: "" },
      { method: other, amount: "" },
    ]);
    setSplitting(true);
  }

  // Sales of supplies and charges of jobs share the counter; the switch chooses which one is on screen.
  const switcher = (
    <div role="group" aria-label="Tipo de cobro" className="grid grid-cols-2 gap-2 lg:[&>button]:px-6">
      {(
        [
          { value: "sale", label: "Venta de insumos" },
          { value: "job", label: "Trabajos" },
        ] as const
      ).map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={mode === option.value}
          onClick={() => setMode(option.value)}
          className={`min-h-11 rounded-xl px-3 text-label-lg font-semibold transition-colors ${
            mode === option.value ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  if (mode === "job") {
    return (
      <div className="mx-auto min-h-dvh max-w-md px-4 pt-5 pb-32 lg:mx-0 lg:min-h-0 lg:max-w-none lg:pt-4 lg:pb-0">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-4">
            <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Puesto de ventas</h1>
            {switcher}
          </div>
          <div className="lg:max-w-3xl">
            <JobChargePanel />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pt-5 pb-32 lg:mx-0 lg:min-h-0 lg:max-w-none lg:pt-4 lg:pb-0">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-4">
          <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Puesto de ventas</h1>
          {switcher}
        </div>

        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex min-w-0 flex-col gap-5">
            {supplies.isPending && <LoadingState />}
            {supplies.isError && (
              <p role="alert" className="text-body-sm text-error">
                No se pudieron cargar los insumos.
              </p>
            )}
            {supplies.data && forSale.length === 0 && (
              <p className="text-body-md text-on-surface-variant">
                Ningún insumo tiene precio de venta. Cargalo desde la ficha del insumo en Stock.
              </p>
            )}

            <section aria-label="Buscar productos" className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:*:w-full">
              <div className="relative xl:w-auto! xl:flex-1">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[20px] text-outline"
                >
                  search
                </span>
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="Buscar repuesto o servicio"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  // oxlint-disable-next-line jsx-a11y/no-autofocus -- the counter starts by searching; phones keep the keyboard closed
                  autoFocus={browsing}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.repeat && !e.nativeEvent.isComposing) addFirstResult();
                  }}
                  placeholder="Buscar repuesto o servicio..."
                  className="h-12 w-full rounded-xl border border-outline-variant bg-surface-container-lowest pr-4 pl-10 text-body-lg text-on-surface shadow-sm placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <button
                type="button"
                onClick={() => setServiceOpen(true)}
                className="min-h-11 self-start rounded-xl border border-outline-variant px-4 text-label-lg font-semibold text-primary hover:bg-surface-container xl:min-h-12 xl:w-auto!"
              >
                Servicio rápido
              </button>
              {catalog.isError && (
                <p role="alert" className="text-body-sm text-error">
                  No se pudieron cargar los servicios.
                </p>
              )}
              {pickService.isError && (
                <p role="alert" className="text-body-sm text-error">
                  No se pudo cargar el servicio. Probá de nuevo.
                </p>
              )}
              {term.trim() !== "" && results.length + serviceResults.length === 0 && !supplies.isPending && !catalog.isPending && (
                <p className="text-body-md text-on-surface-variant">Sin resultados para la búsqueda.</p>
              )}
              {results.length + serviceResults.length > 0 && (
                <ul aria-label="Resultados de búsqueda" className={`flex-col gap-2 ${term.trim() === "" ? "hidden lg:flex" : "flex"}`}>
                  {serviceResults.map((service) => (
                    <li
                      key={service.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-lowest p-3.5 ring-1 ring-outline-variant/40"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-body-lg font-semibold text-on-surface">{service.name}</span>
                        <span className="text-body-sm text-on-surface-variant">{formatMoney(service.salePriceCents)} · Servicio</span>
                      </div>
                      <button
                        type="button"
                        disabled={!supplies.data || pickService.isPending}
                        onClick={() => pickService.mutate(service)}
                        className="min-h-11 shrink-0 rounded-full bg-primary-container px-5 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-95 disabled:bg-surface-container-high disabled:text-on-surface-variant"
                      >
                        Agregar
                      </button>
                    </li>
                  ))}
                  {results.map((supply) => {
                    const outOfStock = supply.stockQuantity <= 0;
                    return (
                      <li
                        key={supply.id}
                        className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-lowest p-3.5 ring-1 ring-outline-variant/40"
                      >
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-body-lg font-semibold text-on-surface">{supply.name}</span>
                          <span id={`stock-${supply.id}`} className="text-body-sm text-on-surface-variant">
                            {formatMoney(supply.salePriceCents ?? 0)} · {outOfStock ? "Agotado" : `Stock: ${stockLabel(supply)}`}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={outOfStock}
                          aria-describedby={outOfStock ? `stock-${supply.id}` : undefined}
                          onClick={() => addSupply(supply.id)}
                          className="min-h-11 shrink-0 rounded-full bg-primary-container px-5 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-95 disabled:bg-surface-container-high disabled:text-on-surface-variant"
                        >
                          Agregar
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Desktop: the sale stays beside the search. Cart and customer scroll inside; the charge is always in view. */}
          <div className="flex flex-col gap-5 lg:sticky lg:top-3 lg:-m-1 lg:max-h-[calc(100dvh-6rem)] lg:gap-3 lg:overflow-y-auto lg:p-1">
            <div className="flex flex-col gap-5 lg:-m-1 lg:min-h-48 lg:gap-3 lg:overflow-y-auto lg:p-1">
              <section aria-label="Venta" className={CARD}>
                <div className="flex items-center justify-between">
                  <h2 className="text-headline-sm font-semibold text-on-surface">Venta</h2>
                  <span className="rounded-full bg-secondary-container px-3 py-1 text-label-md font-semibold text-on-secondary-container">
                    {cartCount === 1 ? "1 producto" : `${cartCount} productos`}
                  </span>
                </div>

                {cartCount === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-center lg:py-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-outline lg:hidden!">
                      shopping_cart
                    </span>
                    <p className="text-body-md text-on-surface-variant">Buscá un producto para agregarlo.</p>
                  </div>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {cartLines.map(({ supply, text, quantity }) => {
                      const invalid = quantity === null || quantity <= 0;
                      const available = availableToSell(supply.id);
                      const overStock = quantity !== null && quantity > available;
                      const subtotal = invalid ? null : Math.round((supply.salePriceCents ?? 0) * quantity);
                      return (
                        <li key={supply.id} className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate text-body-lg font-semibold text-on-surface">{supply.name}</span>
                              <span className="text-body-sm text-on-surface-variant">
                                {formatMoney(supply.salePriceCents ?? 0)} {supply.unit === "unit" ? "c/u" : `por ${UNITS[supply.unit].one}`}
                              </span>
                            </div>
                            <span className="shrink-0 text-headline-sm font-bold text-on-surface">
                              {subtotal === null ? "—" : formatMoney(subtotal)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center rounded-full bg-surface-container-lowest p-1 ring-1 ring-outline-variant/40">
                              <button
                                type="button"
                                aria-label={`Disminuir cantidad de ${supply.name}`}
                                onClick={() => step(supply.id, -1)}
                                className={ICON_BUTTON}
                              >
                                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                                  remove
                                </span>
                              </button>
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Cantidad de ${supply.name}`}
                                aria-invalid={invalid || overStock}
                                value={text}
                                onChange={(e) => setQuantity(supply.id, e.target.value)}
                                className="h-10 w-16 bg-transparent text-center text-body-lg font-semibold text-on-surface focus:outline-none"
                              />
                              <button
                                type="button"
                                aria-label={`Aumentar cantidad de ${supply.name}`}
                                onClick={() => step(supply.id, 1)}
                                className={ICON_BUTTON}
                              >
                                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                                  add
                                </span>
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Quitar ${supply.name}`}
                              onClick={() => removeSupply(supply.id)}
                              className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-label-lg font-medium text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-error"
                            >
                              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                                delete
                              </span>
                              Quitar
                            </button>
                          </div>
                          {invalid && <p className="text-body-sm text-error">Ingresá una cantidad mayor a cero.</p>}
                          {overStock && (
                            <p className="text-body-sm text-error">
                              Stock insuficiente: pediste {formatQuantity(quantity)} y hay {formatQuantity(available)}.
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {services.length > 0 && (
                  <ul aria-label="Servicios en la venta" className="flex flex-col gap-3">
                    {services.map((service) => (
                      <li key={service.key} className="flex flex-col gap-1 rounded-xl bg-surface-container p-4">
                        <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-body-lg font-semibold text-on-surface">{service.description}</span>
                          <span className="text-body-sm text-on-surface-variant">Servicio</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold whitespace-nowrap tabular-nums">{formatMoney(service.unitPriceCents)}</span>
                          <button
                            type="button"
                            aria-label={`Quitar servicio ${service.description}`}
                            onClick={() => removeService(service.key)}
                            className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-label-lg font-medium text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-error"
                          >
                            Quitar
                          </button>
                        </div>
                        </div>
                        {service.supplies.map(({ supplyId, quantity }) => {
                          const supply = byId.get(supplyId);
                          return (
                            supply && (
                              <span key={supplyId} className="text-body-sm text-on-surface-variant">
                                Usa {smallQuantityLabel(quantity, supply.unit)} de {supply.name}
                              </span>
                            )
                          );
                        })}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Cliente" className={CARD}>
                <h2 className="text-headline-sm font-semibold text-on-surface">Cliente</h2>
                <CustomerPicker
                  label="Cliente"
                  selected={customer}
                  onBalanceClick={() => setShowDebts(true)}
                  onSelect={(next) => {
                    setCustomer(next);
                    // A debt belongs to the customer it was loaded for.
                    setDebtCents(0);
                    // A service's bike belongs to one customer: changing the customer keeps the service but drops its bike.
                    setServices((current) => current.map((service) => ({ ...service, bikeId: undefined })));
                  }}
                />
              </section>
            </div>

            <section id="cobro" aria-label="Cobro" className={`${CARD} lg:shrink-0`}>
              <h2 className="text-headline-sm font-semibold text-on-surface">Cobro</h2>
              <div className="flex items-end justify-between">
                <span className="text-label-lg text-on-surface-variant">Total</span>
                <span className="text-headline-md font-bold text-on-surface">{formatMoney(chargeTotalCents)}</span>
              </div>
              {debtCents > 0 && (
                <div className="flex items-center justify-between gap-3 text-body-md text-on-surface-variant">
                  <span>Deuda anterior: {formatMoney(debtCents)}</span>
                  <button type="button" onClick={() => setDebtCents(0)} className="min-h-11 rounded-lg px-2 font-semibold text-primary">
                    Quitar
                  </button>
                </div>
              )}

              {splitting ? (
                <SplitPaymentEditor totalCents={chargeTotalCents} options={PAYMENT_OPTIONS} rows={rows} onChange={setRows} />
              ) : (
              <div role="radiogroup" aria-label="Forma de pago" className="grid grid-cols-2 gap-2">
                {PAYMENT_OPTIONS.map((option) => {
                  const checked = payment === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      aria-label={option.label}
                      onClick={() => setPayment(option.value)}
                      className={`flex min-h-12 items-center gap-2 rounded-xl px-3 text-label-lg transition-colors ${
                        checked
                          ? "bg-primary-container font-semibold text-on-primary-container ring-2 ring-primary"
                          : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                      }`}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                        {option.icon}
                      </span>
                      {option.label}
                    </button>
                  );
                })}
              </div>
              )}
              <button
                type="button"
                aria-pressed={splitting}
                onClick={toggleSplitting}
                className="min-h-11 self-start rounded-full px-3 text-label-lg font-semibold text-primary lg:min-h-8"
              >
                {splitting ? "Cobrar en una sola forma" : "Dividir pago"}
              </button>
              {cashClosed && (
                <p role="alert" className="rounded-xl bg-error-container p-3 text-body-sm text-on-error-container">
                  La caja está cerrada. <Link to="/caja" className="font-semibold underline">Abrila en Caja</Link> para cobrar.
                </p>
              )}
              {debtOnAccount && (
                <p className="text-body-sm text-error">Una deuda no se puede cobrar a cuenta. Elegí otra forma de pago.</p>
              )}
              {needsCustomer && !customer && (
                <p className="text-body-sm text-on-surface-variant">Elegí un cliente para cobrar a cuenta.</p>
              )}

              {error && (
                <p role="alert" className="text-body-sm text-error">
                  {error}
                </p>
              )}
              {done && (
                <p role="status" className="text-body-sm text-on-surface">
                  {done.debtOnly ? "Deuda cobrada" : "Venta registrada"} por {formatMoney(done.totalCents)}.
                </p>
              )}

              <button
                type="button"
                disabled={chargeDisabled}
                onClick={() => sell.mutate()}
                className="min-h-14 w-full rounded-2xl bg-primary-container lg:min-h-12 px-4 text-headline-sm font-semibold text-on-primary-container shadow-sm transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
              >
                {sell.isPending ? "Cobrando..." : `Cobrar ${formatMoney(chargeTotalCents)}`}
              </button>
            </section>
          </div>
        </div>

        <Drawer
          open={showDebts && customer !== null}
          title="Deudas del cliente"
          onClose={() => setShowDebts(false)}
        >
          {customer && (
            <CustomerDebts
              customerId={customer.id}
              onAddToCart={(amount) => {
                setDone(null);
                setDebtCents(amount);
                setShowDebts(false);
              }}
            />
          )}
        </Drawer>

        <Drawer open={serviceOpen} title="Servicio rápido" onClose={closeService}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              addService();
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg text-on-surface">Descripción</span>
              <input
                type="text"
                aria-label="Descripción del servicio"
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- the dialog opens from the keyboard on desktop
                autoFocus={isDesktop()}
                value={serviceDescription}
                onChange={(event) => setServiceDescription(event.target.value)}
                className={SERVICE_FIELD}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg text-on-surface">Precio</span>
              <input
                type="text"
                inputMode="decimal"
                aria-label="Precio del servicio"
                value={servicePrice}
                onChange={(event) => setServicePrice(event.target.value)}
                className={SERVICE_FIELD}
              />
            </label>
            {customer && (
              <label className="flex flex-col gap-1.5">
                <span className="text-label-lg text-on-surface">Bici (opcional)</span>
                <select
                  aria-label="Bici del servicio"
                  value={serviceBikeId}
                  onChange={(event) => setServiceBikeId(event.target.value)}
                  className={SERVICE_FIELD}
                >
                  <option value="">Sin bici</option>
                  {(customerBikes.data ?? []).map((bike) => (
                    <option key={bike.id} value={bike.id}>
                      {`${bike.brand} ${bike.model}`.trim()}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <UsedSuppliesEditor
              supplies={supplies.data ?? []}
              rows={serviceSupplies}
              available={availableForService}
              onChange={setServiceSupplies}
            />
            <button
              type="submit"
              disabled={!serviceReady}
              className="min-h-11 rounded-xl bg-primary px-4 text-label-lg font-semibold text-on-primary disabled:opacity-50"
            >
              Agregar al carrito
            </button>
          </form>
        </Drawer>
      </div>

      {/* Portal: the page wrapper has a transform (enter animation), which would make "fixed" relative to it. */}
      {cartCount > 0 &&
        createPortal(
          <CartTotalBar count={lines.length + services.length} totalCents={chargeTotalCents} />,
          document.body,
        )}
    </div>
  );
}
