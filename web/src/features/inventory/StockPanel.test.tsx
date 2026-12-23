// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { StockPanel } from "./StockPanel";

const supplies = [
  { id: "p1", name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 8 },
  { id: "p2", name: "Cable de freno", unit: "cm", unitCostCents: 20, stockQuantity: 0 },
];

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
  fetchMock = vi.fn(async () => json(supplies));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("stock list", () => {
  it("shows the current stock of each supply as a link to its detail", async () => {
    renderWithClient(<StockPanel />);

    const list = await screen.findByRole("list");
    expect(within(list).getByText("Pastilla")).toBeTruthy();
    expect(within(list).getByText("8 u.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Pastilla/ }).getAttribute("href")).toBe("/stock/p1");
  });

  it("has no purchase or adjustment forms on the list", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    expect(screen.queryByLabelText("Cantidad comprada")).toBeNull();
    expect(screen.queryByLabelText("Cantidad del ajuste")).toBeNull();
    expect(screen.queryByRole("button", { name: "Guardar compra" })).toBeNull();
  });

  it("filters by name", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    fireEvent.change(screen.getByLabelText("Buscar insumo"), { target: { value: "cable" } });
    expect(screen.queryByText("Pastilla")).toBeNull();
    expect(screen.getByText("Cable de freno")).toBeTruthy();
  });

  it("filters by stock status", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    fireEvent.click(within(screen.getByRole("group", { name: "Estado de stock" })).getByRole("button", { name: "Agotados" }));
    expect(screen.queryByText("Pastilla")).toBeNull();
    expect(screen.getByText("Cable de freno")).toBeTruthy();
  });

  it("lists the supplies at or below their minimum, and says when one ran out", async () => {
    fetchMock.mockImplementation(async () =>
      json([
        { id: "a", name: "En el mínimo", unit: "unit", stockQuantity: 2, minStockQuantity: 2 },
        { id: "b", name: "Agotado con mínimo", unit: "unit", stockQuantity: 0, minStockQuantity: 1 },
        { id: "c", name: "Sobre el mínimo", unit: "unit", stockQuantity: 2.5, minStockQuantity: 2 },
        { id: "d", name: "Sin mínimo", unit: "unit", stockQuantity: 0, minStockQuantity: null },
      ]),
    );
    renderWithClient(<StockPanel />);

    expect((await screen.findByRole("link", { name: /Sin mínimo/ })).textContent).toContain("Agotado");
    fireEvent.click(screen.getByRole("button", { name: "Poco stock (2)" }));
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["En el mínimo2 u.", "Agotado con mínimoAgotado"]);
  });

  it("shows the empty notice only after an empty load, and a link to create a supply", async () => {
    fetchMock.mockImplementation(async () => json([]));
    renderWithClient(<StockPanel />);

    expect(await screen.findByText("Todavía no hay insumos cargados")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Nuevo insumo" }).getAttribute("href")).toBe("/stock/new");
  });

  it("shows a loading placeholder, not the empty notice, while supplies load", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    renderWithClient(<StockPanel />);

    expect(screen.getByLabelText("Cargando")).toBeTruthy();
    expect(screen.queryByText("Todavía no hay insumos cargados")).toBeNull();
  });
});
