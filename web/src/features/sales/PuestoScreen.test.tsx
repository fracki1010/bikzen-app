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
    if (url.includes("/api/customers")) return jsonResponse(CUSTOMERS);
    if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
    return jsonResponse(SUPPLIES);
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

  it("totals the lines and sells them with the chosen payment method", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return jsonResponse({ id: "sale-1", totalCents: 1800 + 675 }, 201);
      if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
      return jsonResponse(SUPPLIES);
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
        return jsonResponse(SUPPLIES);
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
        return jsonResponse(SUPPLIES);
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
  it("offers the four payment methods as choices", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByRole("searchbox", { name: "Buscar repuesto o servicio" });
    const options = screen.getAllByRole("radio").map((option) => option.getAttribute("aria-label"));
    expect(options).toEqual(["Efectivo", "Transferencia", "Mercado Pago", "A cuenta"]);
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
