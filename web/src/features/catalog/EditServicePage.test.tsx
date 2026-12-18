// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { EditServicePage } from "./NewServicePage";

const service = {
  id: "s1",
  name: "Tune-up",
  active: true,
  salePriceCents: 2750,
  laborCents: 2500,
  marginPercent: 10,
  priceOverrideCents: null,
  recipe: [{ supplyId: "p1", quantity: 2 }],
};
const supplies = [{ id: "p1", name: "Pastilla", unit: "unit", unitCostCents: 150 }];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return json({ id: "s1" });
    if (url === "/api/services/s1") return json(service);
    if (url === "/api/supplies") return json(supplies);
    return json([]);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderEdit() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/services/s1/edit"]}>
        <Routes>
          <Route path="/services/:serviceId/edit" element={<EditServicePage />} />
          <Route path="/services/:serviceId" element={<p>SERVICE PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("edit service", () => {
  it("the back link names the page it goes to", async () => {
    renderEdit();
    const back = await screen.findByRole("link", { name: /Servicio/ });
    expect(back.getAttribute("href")).toBe("/services/s1");
  });

  it("loads the current values, including every recipe line", async () => {
    renderEdit();
    expect(await screen.findByDisplayValue("Tune-up")).toBeTruthy();
    expect((screen.getByLabelText("Mano de obra") as HTMLInputElement).value).toBe("25,00");
    expect((screen.getByLabelText("Cantidad por bicicleta") as HTMLInputElement).value).toBe("2");
  });

  it("saves the whole recipe and returns to the service", async () => {
    renderEdit();
    fireEvent.change(await screen.findByDisplayValue("Tune-up"), { target: { value: "Tune-up completo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar servicio" }));

    expect(await screen.findByText("SERVICE PAGE")).toBeTruthy();
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "PATCH") as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Tune-up completo",
      description: null,
      laborCents: 2500,
      marginPercent: 10,
      active: true,
      recipe: [{ supplyId: "p1", quantity: 2 }],
    });
  });

  it("saves a fraction of a unit per service, typed with a comma", async () => {
    renderEdit();
    await screen.findByDisplayValue("Tune-up");
    fireEvent.change(screen.getByLabelText("Cantidad por bicicleta"), { target: { value: "0,05" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar servicio" }));

    await screen.findByText("SERVICE PAGE");
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "PATCH") as [string, RequestInit];
    expect(JSON.parse(String(init.body)).recipe).toEqual([{ supplyId: "p1", quantity: 0.05 }]);
  });

  it("does not save a recipe line without a supply", async () => {
    renderEdit();
    await screen.findByDisplayValue("Tune-up");
    fireEvent.click(screen.getByRole("button", { name: "Agregar insumo" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar servicio" }));

    expect((await screen.findByText(/Cada insumo necesita/)).textContent).toMatch(/insumo/i);
    await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === "PATCH")).toBe(false));
  });
});
