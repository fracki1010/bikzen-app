// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { StockPanel } from "./StockPanel";

const supplies = [{ id: "p1", name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 8 }];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json({ id: "m1" }, 201);
    if (String(url) === "/api/supplies") return json(supplies);
    return json([]);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function postCalls() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
}

describe("stock panel", () => {
  it("shows the current stock of each supply", async () => {
    renderWithClient(<StockPanel />);

    const list = await screen.findByRole("list");
    expect(within(list).getByText("Pastilla")).toBeTruthy();
    expect(within(list).getByText("8 u.")).toBeTruthy();
  });

  it("records a purchase with the total paid, converted to cents, and confirms it", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "15.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar compra" }));

    await waitFor(() => expect(postCalls()).toHaveLength(1));
    const [url, init] = postCalls()[0] as [string, RequestInit];
    expect(url).toBe("/api/supplies/p1/purchases");
    expect(JSON.parse(String(init.body))).toEqual({ quantity: 10, totalCostCents: 1500 });
    expect((await screen.findByRole("status")).textContent).toMatch(/Compra registrada/);
  });

  it("requires a reason before recording an adjustment", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    fireEvent.click(screen.getByRole("tab", { name: "Registrar ajuste" }));
    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar ajuste" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(postCalls()).toHaveLength(0);
  });

  it("shows the empty state and disables the movement forms when there are no supplies", async () => {
    fetchMock.mockImplementation(async () => json([]));
    renderWithClient(<StockPanel />);

    expect(await screen.findByText("Todavía no hay insumos cargados")).toBeTruthy();
    expect((screen.getByLabelText("Insumo") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Registrar compra" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("tab", { name: "Registrar ajuste" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("links to creating a new supply from the empty state", async () => {
    fetchMock.mockImplementation(async () => json([]));
    renderWithClient(<StockPanel />);

    await screen.findByText("Todavía no hay insumos cargados");
    expect(screen.getByRole("link", { name: "Nuevo insumo" }).getAttribute("href")).toBe("/stock/new");
  });
});
