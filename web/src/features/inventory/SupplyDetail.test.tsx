// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { SupplyDetail } from "./SupplyDetail";

const supply = { id: "p1", name: "Brake pads", unit: "unit", unitCostCents: 450, stockQuantity: 4 };
const movements = [
  { id: "m1", type: "consumption", quantity: -2, createdAt: "2026-12-10T10:00:00Z" },
  { id: "m2", type: "purchase", quantity: 10, createdAt: "2026-12-01T10:00:00Z" },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function renderSupply() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/stock/p1"]}>
        <Routes>
          <Route path="/stock/:supplyId" element={<SupplyDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/supplies/p1") return json(supply);
      if (url === "/api/supplies/p1/movements") return json(movements);
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("supply detail", () => {
  it("shows the name and current stock with its unit", async () => {
    renderSupply();
    expect(await screen.findByRole("heading", { name: "Brake pads" })).toBeTruthy();
    expect(screen.getByText("4 u.")).toBeTruthy();
  });

  it("lists movements newest first with signed quantities", async () => {
    renderSupply();
    const list = await screen.findByRole("list", { name: "Movimientos" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]?.textContent).toMatch(/Consumo/);
    expect(items[0]?.textContent).toMatch(/-2/);
    expect(items[1]?.textContent).toMatch(/Compra/);
    expect(items[1]?.textContent).toMatch(/\+10/);
  });

  it("opens the purchase form in a drawer and closes it", async () => {
    renderSupply();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar compra" }));

    const dialog = screen.getByRole("dialog", { name: "Registrar compra" });
    expect(within(dialog).getByLabelText("Cantidad comprada")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("confirms a saved purchase and closes the drawer", async () => {
    renderSupply();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar compra" }));
    const dialog = screen.getByRole("dialog", { name: "Registrar compra" });
    fireEvent.change(within(dialog).getByLabelText("Cantidad comprada"), { target: { value: "2" } });
    fireEvent.change(within(dialog).getByLabelText("Total pagado"), { target: { value: "10" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar compra" }));

    expect((await screen.findByRole("status")).textContent).toBe("Compra registrada");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the adjustment form in a drawer", async () => {
    renderSupply();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar ajuste" }));

    const dialog = screen.getByRole("dialog", { name: "Registrar ajuste" });
    expect(within(dialog).getByLabelText("Motivo")).toBeTruthy();
  });
});
