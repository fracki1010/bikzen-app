// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { NewServicePage } from "./NewServicePage";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/catalog/services/new"]}>
        <Routes>
          <Route path="/catalog/services/new" element={<NewServicePage />} />
          <Route path="/catalog" element={<p>CATALOG PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url === "/api/services") return json({ id: "s9" }, 201);
    return json([]);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function postCall() {
  return fetchMock.mock.calls.find(([url, init]) => url === "/api/services" && init?.method === "POST");
}

describe("new service", () => {
  it("creates a service from the labor amount typed with a comma and returns to the catalog", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Service básico" } });
    fireEvent.change(screen.getByLabelText("Mano de obra"), { target: { value: "25,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar servicio" }));

    expect(await screen.findByText("CATALOG PAGE")).toBeTruthy();
    const init = postCall()?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Service básico",
      description: null,
      laborCents: 2500,
      marginPercent: 10,
      priceOverrideCents: null,
      recipe: [],
    });
  });

  it("shows the sale price and profit before saving", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Mano de obra"), { target: { value: "25,00" } });

    expect(await screen.findByText("Precio de venta")).toBeTruthy();
    expect(screen.getByText("$ 27,50")).toBeTruthy();
    expect(screen.getByText("$ 2,50")).toBeTruthy();
  });

  it("requires a name and a valid labor amount without sending a request", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Mano de obra"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar servicio" }));

    expect(await screen.findByText("El nombre es obligatorio.")).toBeTruthy();
    expect(screen.getByText("Ingresá un monto válido, por ejemplo 25,00.")).toBeTruthy();
    expect(postCall()).toBeUndefined();
  });

  it("fills the quantity per bike from how many bikes one unit serves", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/supplies"
        ? json([{ id: "aceite", name: "Aceite", unit: "unit", unitCostCents: 4000, stockQuantity: 3, salePriceCents: 0 }])
        : json([]),
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Agregar insumo" }));
    await screen.findByRole("option", { name: "Aceite" });
    fireEvent.change(screen.getByLabelText("Insumo"), { target: { value: "aceite" } });
    fireEvent.change(screen.getByLabelText("¿Cuántas bicicletas rinde este insumo?"), { target: { value: "20" } });
    expect((screen.getByLabelText("Cantidad por bicicleta") as HTMLInputElement).value).toBe("0,05");
    fireEvent.change(screen.getByLabelText("¿Cuántas bicicletas rinde este insumo?"), { target: { value: "3" } });
    expect((screen.getByLabelText("Cantidad por bicicleta") as HTMLInputElement).value).toBe("0,333");
  });
});
