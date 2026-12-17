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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PuestoScreen", () => {
  it("shows only supplies that have a sale price", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("/api/cash") ? jsonResponse(OPEN_CASH) : jsonResponse(SUPPLIES))));
    renderScreen();

    await screen.findByText("Cable de freno");
    const list = screen.getByRole("list", { name: "Insumos en venta" });
    expect(within(list).getByText("Cable de freno")).toBeTruthy();
    expect(within(list).getByText("Puño")).toBeTruthy();
    expect(within(list).queryByText("Pastilla")).toBeNull();
  });

  it("totals the lines and sells them with the chosen payment method", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return jsonResponse({ id: "sale-1", totalCents: 1800 + 675 }, 201);
      if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
      return jsonResponse(SUPPLIES);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByLabelText("Cantidad de Cable de freno");

    fireEvent.change(screen.getByLabelText("Cantidad de Cable de freno"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Cantidad de Puño"), { target: { value: "1,5" } });

    const detail = screen.getByRole("list", { name: "Detalle de la venta" });
    expect(within(detail).getByText("Cable de freno × 2")).toBeTruthy();
    expect(within(detail).getByText("$ 18,00")).toBeTruthy();
    expect(within(detail).getByText("$ 6,75")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Forma de pago"), { target: { value: "transfer" } });
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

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
    await screen.findByLabelText("Cantidad de Puño");

    fireEvent.change(screen.getByLabelText("Cantidad de Puño"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Cobrar" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Not enough stock of Puño");
  });
});

const CUSTOMERS = [
  { id: "c-ana", name: "Ana Pérez", phone: "1155550001", active: true },
  { id: "c-leo", name: "Leo Gómez", phone: "1155550002", active: true },
];

function accountFetch(onPost?: (url: string, body: unknown) => Response) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return onPost ? onPost(url, JSON.parse(String(init.body))) : jsonResponse({ id: "x", totalCents: 900 }, 201);
    if (url.includes("/balance")) return jsonResponse({ balanceCents: 5000, recentSales: [], recentPayments: [] });
    if (url.includes("/api/customers")) return jsonResponse(CUSTOMERS);
    if (url.includes("/api/cash")) return jsonResponse(OPEN_CASH);
    return jsonResponse(SUPPLIES);
  });
}

describe("PuestoScreen accounts", () => {
  it("offers the four payment methods", async () => {
    vi.stubGlobal("fetch", accountFetch());
    renderScreen();
    await screen.findByLabelText("Cantidad de Puño");
    const options = within(screen.getByLabelText("Forma de pago")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Efectivo", "Transferencia", "Mercado Pago", "A cuenta"]);
  });

  it("requires a customer for an account sale and sends customerId", async () => {
    const fetchMock = accountFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByLabelText("Cantidad de Puño");
    fireEvent.change(screen.getByLabelText("Cantidad de Puño"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Forma de pago"), { target: { value: "account" } });

    const cobrar = screen.getByRole("button", { name: "Cobrar" }) as HTMLButtonElement;
    expect(cobrar.disabled).toBe(true);

    fireEvent.change(within(screen.getByRole("region", { name: "Cobro" })).getByLabelText("Cliente"), { target: { value: "ana" } });
    fireEvent.click(await screen.findByRole("button", { name: /Ana Pérez/ }));
    expect(await screen.findByText("Saldo: $ 50,00")).toBeTruthy();
    expect(cobrar.disabled).toBe(false);

    fireEvent.click(cobrar);
    await waitFor(() => expect(screen.getByText(/Venta registrada/)).toBeTruthy());
    const post = fetchMock.mock.calls.find(([url, init]) => init?.method === "POST" && url === "/api/sales");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      paymentMethod: "account",
      lines: [{ supplyId: "grip", quantity: 1 }],
      customerId: "c-ana",
    });
  });
});
