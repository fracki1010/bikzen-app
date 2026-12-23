// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { NewSupplyPage } from "./NewSupplyPage";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/stock/new"]}>
        <Routes>
          <Route path="/stock/new" element={<NewSupplyPage />} />
          <Route path="/stock" element={<p>STOCK PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json({ id: "p9" }, 201);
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

describe("new supply", () => {
  it("creates the supply with its unit, comma unit cost, minimum and bikes per unit, without asking for stock", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Pastilla" } });
    fireEvent.change(screen.getByLabelText("Costo unitario"), { target: { value: "1,50" } });
    expect(screen.queryByLabelText(/Stock inicial/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Stock mínimo/), { target: { value: "1,5" } });
    fireEvent.change(screen.getByLabelText(/Para cuántas bicis/), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar insumo" }));

    expect(await screen.findByText("STOCK PAGE")).toBeTruthy();
    const [url, init] = postCalls()[0] as [string, RequestInit];
    expect(url).toBe("/api/supplies");
    expect(JSON.parse(String(init.body))).toEqual({ name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 0, salePriceCents: null, minStockQuantity: 1.5, bikesPerUnit: 40 });
  });

  it("leaves the optional data empty and does not ask for bikes on a supply sold by liter", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Aceite" } });
    fireEvent.change(screen.getByLabelText("Costo unitario"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/Para cuántas bicis/), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText("Unidad"), { target: { value: "l" } });
    expect(screen.queryByLabelText(/Para cuántas bicis/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Guardar insumo" }));
    expect(await screen.findByText("STOCK PAGE")).toBeTruthy();
    expect(JSON.parse(String((postCalls()[0] as [string, RequestInit])[1].body))).toMatchObject({ minStockQuantity: null, bikesPerUnit: null });
  });

  it("marks the name when it is repeated, and keeps the form", async () => {
    fetchMock.mockImplementation(async () => json({ code: "DUPLICATE", message: "A supply with this name already exists" }, 409));
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Pastilla" } });
    fireEvent.change(screen.getByLabelText("Costo unitario"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar insumo" }));
    expect(await screen.findByText("Ya existe un insumo con ese nombre.")).toBeTruthy();
    expect(screen.getByLabelText("Nombre").getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByRole("button", { name: "Guardar insumo" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("rejects an invalid minimum or number of bikes without sending a request", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Pastilla" } });
    fireEvent.change(screen.getByLabelText("Costo unitario"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/Stock mínimo/), { target: { value: "-1" } });
    fireEvent.change(screen.getByLabelText(/Para cuántas bicis/), { target: { value: "2,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar insumo" }));
    expect(await screen.findByText("Ingresá un número desde 0, con hasta tres decimales.")).toBeTruthy();
    expect(screen.getByText("Ingresá un número entero, de 1 a 1000.")).toBeTruthy();
    expect(postCalls()).toHaveLength(0);
  });

  it("rejects an invalid unit cost without sending a request", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Pastilla" } });
    fireEvent.change(screen.getByLabelText("Costo unitario"), { target: { value: "1.500,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar insumo" }));

    expect(await screen.findByText("Ingresá un monto válido, por ejemplo 1,50.")).toBeTruthy();
    expect(postCalls()).toHaveLength(0);
  });
});
