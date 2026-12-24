// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { PuestoScreen } from "./PuestoScreen";

const SUPPLIES = [
  { id: "cable", name: "Cable de freno", unit: "unit", stockQuantity: 5, unitCostCents: 300, salePriceCents: 900 },
  { id: "grip", name: "Puño", unit: "unit", stockQuantity: 2, unitCostCents: 200, salePriceCents: 450 },
  { id: "pastilla", name: "Pastilla", unit: "unit", stockQuantity: 4, unitCostCents: 150, salePriceCents: null },
];

const OPEN_CASH = {
  session: { id: "c1", status: "open", openingCents: 1000, countedCents: null, expectedCents: null, differenceCents: null },
  cashSalesCents: 0,
  expectedCents: 1000,
};

const CUSTOMERS = [
  { id: "c-ana", name: "Ana Pérez", phone: "1155550001", active: true },
  { id: "c-leo", name: "Leo Gómez", phone: "1155550002", active: true },
  { id: "consumidor-final", name: "Consumidor final", phone: "", active: true },
];

const OPEN_DEBTS = [
  {
    saleId: "s1",
    createdAt: "2026-12-10T10:00:00.000Z",
    amountCents: 3000,
    pendingCents: 1000,
    description: "Cambio de cubierta",
    bike: "Trek Marlin",
  },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PuestoScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// Types in the search box and adds the first result to the sale.
function addSupply(search: string) {
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar repuesto o servicio" }), { target: { value: search } });
  fireEvent.click(within(screen.getByRole("list", { name: "Resultados de búsqueda" })).getByRole("button", { name: "Agregar" }));
}

function choosePayment(label: string) {
  fireEvent.click(screen.getByRole("radio", { name: label }));
}

const chargeButton = () => screen.getByRole("button", { name: /^Cobrar/ }) as HTMLButtonElement;

function accountFetch(onPost?: (url: string, body: unknown) => Response) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return onPost ? onPost(url, JSON.parse(String(init.body))) : jsonResponse({ id: "sale-1", totalCents: 900 }, 201);
    }
    if (url.includes("/balance")) return jsonResponse({ balanceCents: 5000, recentSales: [], recentPayments: [] });
    if (url.includes("/debts")) return jsonResponse(OPEN_DEBTS);
    if (url.includes("/api/customers")) return jsonResponse(CUSTOMERS);
    if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
    return jsonResponse(url.includes("/api/services") ? [] : SUPPLIES);
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PuestoScreen", () => {
  it("searches only supplies that have a sale price", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();

    fireEvent.change(await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" }), { target: { value: "Cable" } });
    const results = screen.getByRole("list", { name: "Resultados de búsqueda" });
    expect(within(results).getByText("Cable de freno")).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar repuesto o servicio" }), { target: { value: "Pastilla" } });
    expect(screen.getByText("Sin resultados para la búsqueda.")).toBeTruthy();
  });

  it("says a supply ran out and does not let it be added", async () => {
    const base = accountFetch();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.endsWith("/api/supplies") ? jsonResponse([{ ...SUPPLIES[0], stockQuantity: 0 }]) : base(url, init))));
    renderScreen();
    fireEvent.change(await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" }), { target: { value: "Cable" } });
    const results = within(await screen.findByRole("list", { name: "Resultados de búsqueda" }));
    expect(results.getByText("$ 9,00 · Agotado")).toBeTruthy();
    expect((results.getByRole("button", { name: "Agregar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  describe("search on desktop", () => {
    const CHAIN = { ...SUPPLIES[0], id: "cadena", name: "Cadena", stockQuantity: 0 };
    const search = () => screen.getByRole("searchbox", { name: "Buscar repuesto o servicio" });
    const pressEnter = (text: string) => {
      fireEvent.change(search(), { target: { value: text } });
      fireEvent.keyDown(search(), { key: "Enter" });
    };
    const openCounter = async (desktop: boolean, supplies: unknown[] = [CHAIN, ...SUPPLIES]) => {
      const base = accountFetch();
      vi.stubGlobal("matchMedia", () => ({ matches: desktop }));
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/api/supplies")) return jsonResponse(supplies);
        if (url.endsWith("/api/services")) return jsonResponse([{ id: "s1", name: "Lavado", salePriceCents: 5000 }]);
        if (url.endsWith("/api/services/s1")) return jsonResponse({ id: "s1", name: "Lavado", salePriceCents: 5000, recipe: [] });
        return base(url, init);
      }));
      renderScreen();
      // Both lists answered: typing now finds products and services.
      fireEvent.change(search(), { target: { value: "a" } });
      await screen.findByText("Lavado");
      await screen.findByText("Cable de freno");
      fireEvent.change(search(), { target: { value: "" } });
    };
    const sale = () => within(screen.getByRole("region", { name: "Venta" }));

    it("starts in the search with the products listed, and Enter adds the first one in stock", async () => {
      await openCounter(true);
      expect(document.activeElement).toBe(search());
      expect(within(screen.getByRole("list", { name: "Resultados de búsqueda" })).getByText("Cable de freno")).toBeTruthy();
      pressEnter("ca");
      expect(sale().getByText("Cable de freno")).toBeTruthy();
      expect(sale().queryByText("Cadena")).toBeNull();
    });

    it("Enter adds nothing without text or when the only match ran out", async () => {
      await openCounter(true);
      pressEnter("");
      pressEnter("cadena");
      expect(sale().getByText("0 productos")).toBeTruthy();
    });

    it("Enter on a service opens its form, like its button", async () => {
      await openCounter(true);
      pressEnter("lavado");
      const dialog = await screen.findByRole("dialog", { name: "Servicio rápido" });
      expect((within(dialog).getByLabelText("Descripción del servicio") as HTMLInputElement).value).toBe("Lavado");
      expect(dialog.contains(document.activeElement)).toBe(true);
      fireEvent.click(within(dialog).getByRole("button", { name: "Agregar al carrito" }));
      expect(sale().getByText("Lavado")).toBeTruthy();
      expect(document.activeElement).toBe(search());
    });

    it("goes back to the search after charging", async () => {
      await openCounter(true);
      pressEnter("cable");
      chargeButton().focus();
      fireEvent.click(chargeButton());
      await waitFor(() => expect(document.activeElement).toBe(search()));
    });

    it("a held Enter adds nothing", async () => {
      await openCounter(true);
      fireEvent.change(search(), { target: { value: "cable" } });
      fireEvent.keyDown(search(), { key: "Enter", repeat: true });
      expect(sale().getByText("0 productos")).toBeTruthy();
    });

    it("changes nothing on a phone", async () => {
      await openCounter(false);
      expect(document.activeElement).not.toBe(search());
      expect(screen.queryByRole("list", { name: "Resultados de búsqueda" })).toBeNull();
      pressEnter("cable");
      expect(sale().getByText("0 productos")).toBeTruthy();
    });
  });

  it("totals the lines and sells them with the chosen payment method", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return jsonResponse({ id: "sale-1", totalCents: 1800 + 675 }, 201);
      if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
      return jsonResponse(url.includes("/api/services") ? [] : SUPPLIES);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    addSupply("Cable");
    fireEvent.change(screen.getByLabelText("Cantidad de Cable de freno"), { target: { value: "2" } });
    addSupply("Puño");
    fireEvent.change(screen.getByLabelText("Cantidad de Puño"), { target: { value: "1,5" } });

    const sale = screen.getByRole("region", { name: "Venta" });
    expect(within(sale).getByText("2 productos")).toBeTruthy();
    expect(within(sale).getByText("$ 18,00")).toBeTruthy();
    expect(within(sale).getByText("$ 6,75")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Cobro" })).getByText("$ 24,75")).toBeTruthy();

    choosePayment("Transferencia");
    fireEvent.click(chargeButton());

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("$ 24,75"));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      paymentMethod: "transfer",
      lines: [
        { supplyId: "cable", quantity: 2 },
        { supplyId: "grip", quantity: 1.5 },
      ],
    });
  });

  it("shows the cart total in a bar that scrolls to the charge section", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    expect(screen.queryByRole("region", { name: "Total del carrito" })).toBeNull();

    addSupply("Cable");
    fireEvent.change(screen.getByLabelText("Cantidad de Cable de freno"), { target: { value: "2" } });
    const bar = within(screen.getByRole("region", { name: "Total del carrito" }));
    expect(bar.getByText("1 producto")).toBeTruthy();
    expect(bar.getByText("$ 18,00")).toBeTruthy();
    expect(bar.getByRole("button", { name: "Ir a cobrar" })).toBeTruthy();
  });

  it("keeps a line with an empty quantity visible, flags it and charges nothing for it", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    addSupply("Cable");
    fireEvent.change(screen.getByLabelText("Cantidad de Cable de freno"), { target: { value: "" } });
    expect(screen.getByText("Ingresá una cantidad mayor a cero.")).toBeTruthy();
    expect(chargeButton().disabled).toBe(true);

    // Adding the product again restores the quantity to 1.
    addSupply("Cable");
    expect((screen.getByLabelText("Cantidad de Cable de freno") as HTMLInputElement).value).toBe("1");
    expect(screen.queryByText("Ingresá una cantidad mayor a cero.")).toBeNull();
    expect(chargeButton().disabled).toBe(false);
  });

  it("shows the server message when the sale is refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") return jsonResponse({ code: "INSUFFICIENT_STOCK", message: "Not enough stock of Puño" }, 409);
        if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
        return jsonResponse(url.includes("/api/services") ? [] : SUPPLIES);
      }),
    );
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    addSupply("Puño");
    fireEvent.change(screen.getByLabelText("Cantidad de Puño"), { target: { value: "3" } });
    fireEvent.click(chargeButton());

    expect((await screen.findByRole("alert")).textContent).toBe("Not enough stock of Puño");
  });

  it("warns on the line when the quantity is above the stock", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    addSupply("Puño");
    fireEvent.change(screen.getByLabelText("Cantidad de Puño"), { target: { value: "3" } });

    expect(screen.getByText("Stock insuficiente: pediste 3 y hay 2.")).toBeTruthy();
    expect(screen.getByLabelText("Cantidad de Puño").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("PuestoScreen cash gate", () => {
  it("does not charge while the cash drawer is closed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/api/cash")) return jsonResponse(null);
        return jsonResponse(url.includes("/api/services") ? [] : SUPPLIES);
      }),
    );
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    addSupply("Puño");
    expect(await screen.findByText(/La caja está cerrada/)).toBeTruthy();
    expect(chargeButton().disabled).toBe(true);
  });
});

describe("PuestoScreen accounts", () => {
  it("offers every payment method as a choice, also when the payment is split", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    const options = screen.getAllByRole("radio").map((option) => option.getAttribute("aria-label"));
    const labels = ["Efectivo", "Transferencia", "Mercado Pago", "Cheque", "Otro", "A cuenta"];
    expect(options).toEqual(labels);
    addSupply("Puño");
    fireEvent.click(screen.getByRole("button", { name: "Dividir pago" }));
    const parts = within(screen.getByLabelText("Forma de pago de la parte 1")).getAllByRole("option");
    expect(parts.map((option) => option.textContent)).toEqual(labels);
  });

  it("lists Consumidor final first when no name is typed", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    const options = await screen.findAllByRole("button", { name: /Consumidor final|Ana Pérez/ });
    expect(options[0]?.textContent).toContain("Consumidor final");
  });

  it("requires a customer for an account sale and sends customerId", async () => {
    const fetchMock = accountFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    addSupply("Puño");
    choosePayment("A cuenta");

    expect(chargeButton().disabled).toBe(true);

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente por nombre o teléfono" }), { target: { value: "ana" } });
    fireEvent.click(await screen.findByRole("button", { name: /Ana Pérez/ }));
    expect(await screen.findByText("Saldo: $ 50,00")).toBeTruthy();
    expect(chargeButton().disabled).toBe(false);

    fireEvent.click(chargeButton());
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Venta registrada"));
    const post = fetchMock.mock.calls.find(([url, init]) => init?.method === "POST" && url === "/api/sales");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      paymentMethod: "account",
      lines: [{ supplyId: "grip", quantity: 1 }],
      customerId: "c-ana",
    });
  });

  it("charges an account sale to Consumidor final without naming a client", async () => {
    const fetchMock = accountFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    addSupply("Puño");
    choosePayment("A cuenta");

    fireEvent.click(await screen.findByRole("button", { name: /Consumidor final/ }));
    fireEvent.click(chargeButton());
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Venta registrada"));
    const post = fetchMock.mock.calls.find(([url, init]) => init?.method === "POST" && url === "/api/sales");
    expect(JSON.parse(String(post?.[1]?.body)).customerId).toBe("consumidor-final");
  });

  it("does not create customers at the counter; it points to the customer page", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente por nombre o teléfono" }), { target: { value: "Zoe" } });
    expect(await screen.findByText(/No encontramos a ese cliente/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar cliente" })).toBeNull();
    expect(screen.getByRole("link", { name: "Crealo en Clientes" }).getAttribute("href")).toBe("/customers/new");
  });

  it("changes the selected customer through the Cambiar button", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente por nombre o teléfono" }), { target: { value: "ana" } });
    fireEvent.click(await screen.findByRole("button", { name: /Ana Pérez/ }));
    fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));

    expect(screen.getByRole("searchbox", { name: "Buscar cliente por nombre o teléfono" })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente por nombre o teléfono" }), { target: { value: "leo" } });
    fireEvent.click(await screen.findByRole("button", { name: /Leo Gómez/ }));
    expect(await screen.findByText("Leo Gómez")).toBeTruthy();
  });
});

describe("PuestoScreen quick service", () => {
  it("adds a quick service to the cart and charges it without a customer", async () => {
    const fetchMock = accountFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    fireEvent.click(screen.getByRole("button", { name: "Servicio rápido" }));
    fireEvent.change(screen.getByLabelText("Descripción del servicio"), { target: { value: "Cambio de cubierta" } });
    fireEvent.change(screen.getByLabelText("Precio del servicio"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar al carrito" }));

    const services = within(screen.getByRole("list", { name: "Servicios en la venta" }));
    expect(services.getByText("Cambio de cubierta")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Total del carrito" })).getByText("$ 1.500,00")).toBeTruthy();
    expect(chargeButton().disabled).toBe(false);

    fireEvent.click(chargeButton());
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
      expect(post).toBeTruthy();
      const body = JSON.parse(String(post?.[1]?.body));
      expect(body.lines).toEqual([{ kind: "service", description: "Cambio de cubierta", unitPriceCents: 150000 }]);
      expect(body.customerId).toBeUndefined();
    });
  });
});

describe("PuestoScreen supplies used in a quick service", () => {
  const OIL = { id: "aceite", name: "Aceite", unit: "l", stockQuantity: 0.02, unitCostCents: 1000000, salePriceCents: null };

  async function openService(postResponse = () => jsonResponse({ id: "sale-1", totalCents: 150000 }, 201)) {
    const base = accountFetch(postResponse);
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      url.includes("/api/supplies") ? jsonResponse([...SUPPLIES, OIL]) : base(url, init),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    return () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init?.body)));
  }

  function fillService(description: string) {
    fireEvent.click(screen.getByRole("button", { name: "Servicio rápido" }));
    fireEvent.change(screen.getByLabelText("Descripción del servicio"), { target: { value: description } });
    fireEvent.change(screen.getByLabelText("Precio del servicio"), { target: { value: "1500" } });
  }

  function use(name: string) {
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar insumo usado" }), { target: { value: name } });
    fireEvent.click(within(screen.getByRole("list", { name: "Insumos encontrados" })).getByRole("button", { name: new RegExp(name) }));
  }

  const addButton = () => screen.getByRole("button", { name: "Agregar al carrito" }) as HTMLButtonElement;

  it("takes milliliters, shows what is left and its cost, and charges only the service price", async () => {
    const posts = await openService();
    fillService("Engrase");
    use("Aceite");
    expect(screen.getByText(/^Falta la cantidad\./)).toBeTruthy();
    expect(addButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "5 ml de Aceite" }));
    expect(screen.getByText("Quedan 0,015 l · Costo $ 50,00")).toBeTruthy();
    use("Pastilla");
    fireEvent.click(screen.getByRole("button", { name: "½ u. de Pastilla" }));
    expect(screen.getByText("Costo de insumos: $ 50,75")).toBeTruthy();
    fireEvent.click(addButton());

    const services = within(screen.getByRole("list", { name: "Servicios en la venta" }));
    expect(services.getByText("Usa 5 ml de Aceite")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cobrar $ 1.500,00" }));
    await screen.findByRole("status");
    expect(posts()[0].lines).toEqual([
      {
        kind: "service",
        description: "Engrase",
        unitPriceCents: 150000,
        supplies: [
          { supplyId: "aceite", quantity: 0.005 },
          { supplyId: "pastilla", quantity: 0.5 },
        ],
      },
    ]);
  });

  it("counts what the sale already takes and does not add more than what is left", async () => {
    await openService();
    addSupply("Cable");
    fireEvent.change(screen.getByLabelText("Cantidad de Cable de freno"), { target: { value: "4" } });
    fillService("Cambio de cable");
    use("Cable");
    const field = screen.getByLabelText("Cantidad usada de Cable de freno en u.");
    fireEvent.change(field, { target: { value: "1,5" } });
    expect(screen.getByText("Stock insuficiente: quedan 1 u.")).toBeTruthy();
    expect(addButton().disabled).toBe(true);
    fireEvent.change(field, { target: { value: "1" } });
    expect(addButton().disabled).toBe(false);
    fireEvent.click(addButton());
    // What the service uses is no longer available to sell.
    fireEvent.change(screen.getByLabelText("Cantidad de Cable de freno"), { target: { value: "5" } });
    expect(screen.getByText("Stock insuficiente: pediste 5 y hay 4.")).toBeTruthy();
  });

  it("refuses fractions of a milliliter", async () => {
    await openService();
    fillService("Engrase");
    use("Aceite");
    fireEvent.change(screen.getByLabelText("Cantidad usada de Aceite en ml"), { target: { value: "2,5" } });
    expect(screen.getByText("Ingresá una cantidad mayor a cero, en ml enteros.")).toBeTruthy();
    expect(addButton().disabled).toBe(true);
  });

  it("says in Spanish that the stock is not enough when the server refuses, and keeps the sale", async () => {
    await openService(() => jsonResponse({ code: "INSUFFICIENT_STOCK", message: "Not enough stock of Aceite" }, 409));
    fillService("Engrase");
    use("Aceite");
    fireEvent.click(screen.getByRole("button", { name: "5 ml de Aceite" }));
    fireEvent.click(addButton());
    fireEvent.click(chargeButton());
    expect((await screen.findByRole("alert")).textContent).toContain("El stock no alcanza");
    expect(screen.getByRole("list", { name: "Servicios en la venta" })).toBeTruthy();
  });
});

describe("PuestoScreen catalog services", () => {
  const OIL = { id: "aceite", name: "Aceite", unit: "l", stockQuantity: 1, unitCostCents: 1000000, salePriceCents: null };
  const SERVICE = { id: "sv1", name: "Cambio de cámara", description: null, active: true, salePriceCents: 1200050 };

  async function open(recipe: { supplyId: string; quantity: number }[], detail = () => jsonResponse({ ...SERVICE, recipe }), list = () => jsonResponse([SERVICE])) {
    const base = accountFetch();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/services")) return list();
      if (url.endsWith("/api/services/sv1")) return detail();
      if (url.endsWith("/api/supplies")) return jsonResponse([...SUPPLIES, OIL]);
      return base(url, init);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    fireEvent.change(await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" }), { target: { value: "CAMARA" } });
    return fetchMock;
  }
  const pick = async () =>
    fireEvent.click(within(await screen.findByRole("list", { name: "Resultados de búsqueda" })).getByRole("button", { name: "Agregar" }));
  const addButton = async () => (await screen.findByRole("button", { name: "Agregar al carrito" })) as HTMLButtonElement;

  it("finds a service without typing its accent and charges it with its price and recipe", async () => {
    const fetchMock = await open([
      { supplyId: "aceite", quantity: 0.005 },
      { supplyId: "pastilla", quantity: 1 },
      { supplyId: "pastilla", quantity: 0.5 },
    ]);
    expect(await screen.findByText("$ 12.000,50 · Servicio")).toBeTruthy();
    await pick();
    const add = await addButton();
    expect((screen.getByLabelText("Precio del servicio") as HTMLInputElement).value).toBe("12000,50");
    expect((screen.getByLabelText("Cantidad usada de Aceite en ml") as HTMLInputElement).value).toBe("5");
    fireEvent.click(add);
    fireEvent.click(screen.getByRole("button", { name: "Cobrar $ 12.000,50" }));
    await screen.findByRole("status");
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body)).lines).toEqual([
      {
        kind: "service",
        description: "Cambio de cámara",
        unitPriceCents: 1200050,
        supplies: [
          { supplyId: "aceite", quantity: 0.005 },
          { supplyId: "pastilla", quantity: 1.5 },
        ],
      },
    ]);
  });

  it("does not add the service while its recipe needs more than the stock", async () => {
    await open([{ supplyId: "grip", quantity: 3 }]);
    await pick();
    expect((await addButton()).disabled).toBe(true);
    expect(screen.getByText("Stock insuficiente: quedan 2 u.")).toBeTruthy();
  });

  it("leaves nothing in the quick service form when a chosen service is not added", async () => {
    await open([{ supplyId: "pastilla", quantity: 1 }]);
    await pick();
    await addButton();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cerrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Servicio rápido" }));
    expect((screen.getByLabelText("Descripción del servicio") as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("list", { name: "Insumos usados en el servicio" })).toBeNull();
  });

  it("says so instead of opening the form when a recipe supply is not in the list", async () => {
    await open([{ supplyId: "borrado", quantity: 1 }]);
    await pick();
    expect((await screen.findByRole("alert")).textContent).toContain("No se pudo cargar el servicio.");
    expect(screen.queryByRole("button", { name: "Agregar al carrito" })).toBeNull();
  });

  it("says when the services or the chosen one cannot be loaded", async () => {
    const failed = () => new Response("{}", { status: 500 });
    await open([], failed);
    await pick();
    expect((await screen.findByRole("alert")).textContent).toContain("No se pudo cargar el servicio.");
    cleanup();
    await open([], undefined, failed);
    expect((await screen.findByRole("alert")).textContent).toBe("No se pudieron cargar los servicios.");
  });
});

describe("PuestoScreen customer debts", () => {
  it("opens the customer's open debts from the balance and shows what is still owed", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    fireEvent.change(screen.getByPlaceholderText("Nombre o teléfono"), { target: { value: "Ana" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Resultados de Cliente" })).getByRole("button", { name: /Ana/ }));

    fireEvent.click(await screen.findByRole("button", { name: /^Saldo:/ }));

    const debts = within(await screen.findByRole("list", { name: "Deudas del cliente" }));
    expect(debts.getByText("Cambio de cubierta")).toBeTruthy();
    expect(debts.getByText("Trek Marlin", { exact: false })).toBeTruthy();
    expect(debts.getByText("$ 10,00")).toBeTruthy();
    expect(debts.getByText("Total $ 30,00, ya pagado $ 20,00")).toBeTruthy();
  });
});

describe("PuestoScreen debt charge", () => {
  it("adds the customer's pending debt to the charge and sends it with the cart in one sale", async () => {
    const fetchMock = accountFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });

    fireEvent.change(screen.getByPlaceholderText("Nombre o teléfono"), { target: { value: "Ana" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Resultados de Cliente" })).getByRole("button", { name: /Ana/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Saldo:/ }));
    const debtList = await screen.findByRole("list", { name: "Deudas del cliente" });
    fireEvent.click(within(debtList.closest("div") as HTMLElement).getAllByRole("button", { name: "Agregar al carrito" })[0]!);

    expect(screen.getByText("Deuda anterior: $ 10,00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cobrar $ 10,00" })).toBeTruthy();
    expect(chargeButton().disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Servicio rápido" }));
    fireEvent.change(screen.getByLabelText("Descripción del servicio"), { target: { value: "Cambio de cubierta" } });
    fireEvent.change(screen.getByLabelText("Precio del servicio"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar al carrito" }));

    expect(screen.getByRole("button", { name: "Cobrar $ 1.510,00" })).toBeTruthy();
    fireEvent.click(chargeButton());
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
      expect(post).toBeTruthy();
      const body = JSON.parse(String(post?.[1]?.body));
      expect(body.debtPaymentCents).toBe(1000);
      expect(body.customerId).toBe(CUSTOMERS[0]!.id);
      expect(body.lines).toEqual([{ kind: "service", description: "Cambio de cubierta", unitPriceCents: 150000 }]);
    });
  });

  async function addDebt(fetchMock: ReturnType<typeof accountFetch>) {
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    fireEvent.change(screen.getByPlaceholderText("Nombre o teléfono"), { target: { value: "Ana" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Resultados de Cliente" })).getByRole("button", { name: /Ana/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Saldo:/ }));
    await screen.findByRole("list", { name: "Deudas del cliente" });
    fireEvent.click(screen.getByRole("button", { name: "Agregar al carrito" }));
    return () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url, init]) => [url, JSON.parse(String(init?.body))]);
  }

  it("charges a debt alone as a customer payment, not as a sale", async () => {
    const posts = await addDebt(accountFetch(() => jsonResponse({ id: "p1", ids: ["p1"] }, 201)));
    choosePayment("Transferencia");
    fireEvent.click(screen.getByRole("button", { name: "Cobrar $ 10,00" }));
    expect((await screen.findByRole("status")).textContent).toBe("Deuda cobrada por $ 10,00.");
    expect(posts()).toEqual([["/api/customers/c-ana/payments", { payments: [{ method: "transfer", amountCents: 1000 }], origin: "counter" }]]);
    expect(screen.queryByText(/Deuda anterior/)).toBeNull();
    expect(chargeButton().disabled).toBe(true);
  });

  it("charges a debt alone with a check", async () => {
    const posts = await addDebt(accountFetch(() => jsonResponse({ id: "p1", ids: ["p1"] }, 201)));
    choosePayment("Cheque");
    fireEvent.click(screen.getByRole("button", { name: "Cobrar $ 10,00" }));
    await screen.findByText("Deuda cobrada por $ 10,00.");
    expect(posts()).toEqual([["/api/customers/c-ana/payments", { payments: [{ method: "check", amountCents: 1000 }], origin: "counter" }]]);
  });

  it("charges a debt alone split in two methods", async () => {
    const posts = await addDebt(accountFetch(() => jsonResponse({ id: "p1", ids: ["p1", "p2"] }, 201)));
    fireEvent.click(screen.getByRole("button", { name: "Dividir pago" }));
    const charge = () => screen.getByRole("button", { name: "Cobrar $ 10,00" }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText("Monto de la parte 1"), { target: { value: "4" } });
    expect(charge().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Monto de la parte 2"), { target: { value: "6" } });
    fireEvent.click(charge());
    await screen.findByText("Deuda cobrada por $ 10,00.");
    expect(posts()).toEqual([
      ["/api/customers/c-ana/payments", { payments: [{ method: "cash", amountCents: 400 }, { method: "transfer", amountCents: 600 }], origin: "counter" }],
    ]);
  });

  it("does not charge a debt on account", async () => {
    const posts = await addDebt(accountFetch());
    choosePayment("A cuenta");
    expect(chargeButton().disabled).toBe(true);
    expect(screen.getByText("Una deuda no se puede cobrar a cuenta. Elegí otra forma de pago.")).toBeTruthy();
    expect(posts()).toEqual([]);
  });

  it("does not charge the debt alone while the cart has a product with an invalid quantity", async () => {
    await addDebt(accountFetch());
    addSupply("cable");
    fireEvent.change(screen.getByRole("textbox", { name: "Cantidad de Cable de freno" }), { target: { value: "" } });
    expect(chargeButton().disabled).toBe(true);
  });

  it("explains that the debt was already paid and reloads the balance", async () => {
    const fetchMock = accountFetch(() => jsonResponse({ code: "DEBT_ALREADY_PAID", message: "English message" }, 409));
    await addDebt(fetchMock);
    const balanceReads = () => fetchMock.mock.calls.filter(([url]) => url.includes("/balance")).length;
    const before = balanceReads();
    fireEvent.click(chargeButton());
    expect((await screen.findByRole("alert")).textContent).toBe("El cliente debe menos que ese monto. Revisá su saldo.");
    await waitFor(() => expect(balanceReads()).toBeGreaterThan(before));
    expect(screen.queryByText(/Deuda anterior/)).toBeNull();
    expect(chargeButton().disabled).toBe(true);
  });

  it("takes out only the debt when it was already paid and the cart also has a product", async () => {
    const fetchMock = accountFetch(() => jsonResponse({ code: "DEBT_ALREADY_PAID", message: "English message" }, 400));
    const posts = await addDebt(fetchMock);
    addSupply("cable");
    const balanceReads = () => fetchMock.mock.calls.filter(([url]) => url.includes("/balance")).length;
    const before = balanceReads();
    fireEvent.click(chargeButton());
    expect((await screen.findByRole("alert")).textContent).toBe("El cliente debe menos que ese monto. Revisá su saldo.");
    expect(posts()).toEqual([["/api/sales", expect.objectContaining({ debtPaymentCents: 1000 })]]);
    await waitFor(() => expect(balanceReads()).toBeGreaterThan(before));
    expect(screen.queryByText(/Deuda anterior/)).toBeNull();
    expect(screen.getByRole("textbox", { name: "Cantidad de Cable de freno" })).toBeTruthy();
    expect(chargeButton().disabled).toBe(false);
  });

  it("charges only the typed part of a debt, and refuses more than what is owed", async () => {
    const fetchMock = accountFetch(() => jsonResponse({ id: "p1", ids: ["p1"] }, 201));
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    fireEvent.change(screen.getByPlaceholderText("Nombre o teléfono"), { target: { value: "Ana" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Resultados de Cliente" })).getByRole("button", { name: /Ana/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Saldo:/ }));
    const amount = await screen.findByLabelText("Monto a cobrar");
    const add = () => screen.getByRole("button", { name: "Agregar al carrito" }) as HTMLButtonElement;
    fireEvent.change(amount, { target: { value: "10,01" } });
    expect(add().disabled).toBe(true);
    fireEvent.change(amount, { target: { value: "4" } });
    fireEvent.click(add());
    expect(screen.getByRole("button", { name: "Cobrar $ 4,00" })).toBeTruthy();
  });

  it("sends the bike chosen for a quick service", async () => {
    const base = accountFetch();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      url.endsWith("/bikes") ? jsonResponse([{ id: "b1", brand: "Oxford", model: "Rutero" }]) : base(url, init),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    fireEvent.change(screen.getByPlaceholderText("Nombre o teléfono"), { target: { value: "Ana" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Resultados de Cliente" })).getByRole("button", { name: /Ana/ }));
    fireEvent.click(screen.getByRole("button", { name: "Servicio rápido" }));
    await screen.findByRole("option", { name: "Oxford Rutero" });
    fireEvent.change(screen.getByLabelText("Bici del servicio"), { target: { value: "b1" } });
    fireEvent.change(screen.getByLabelText("Descripción del servicio"), { target: { value: "Ajuste" } });
    fireEvent.change(screen.getByLabelText("Precio del servicio"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar al carrito" }));
    fireEvent.click(chargeButton());
    await screen.findByRole("status");
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body)).lines).toEqual([{ kind: "service", description: "Ajuste", unitPriceCents: 1500, bikeId: "b1" }]);
  });

  it("keeps the debt in the charge when the payment fails", async () => {
    await addDebt(accountFetch(() => jsonResponse({ code: "INTERNAL" }, 500)));
    fireEvent.click(chargeButton());
    expect((await screen.findByRole("alert")).textContent).toBe("No se pudo registrar el cobro de la deuda.");
    expect(screen.getByText("Deuda anterior: $ 10,00")).toBeTruthy();
  });
});
