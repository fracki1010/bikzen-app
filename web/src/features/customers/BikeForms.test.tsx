// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { EditBikePage, NewBikePage } from "./BikeForms";

const bike = { id: "b1", brand: "Oxford", model: "Rutero", identifier: "blue", customerId: "c1", customerName: "Ana Pérez" };

function bodyOf(fetchMock: ReturnType<typeof vi.fn>, method: string, url: string) {
  const call = fetchMock.mock.calls.find(([u, init]) => u === url && init?.method === method);
  if (!call) throw new Error(`No ${method} ${url}`);
  return JSON.parse(call[1].body);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderAt(path: string, routes: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url === "/api/bikes") return json({ id: "b9" }, 201);
    if (init?.method === "PATCH" && url === "/api/bikes/b1") return json({ ok: true });
    if (url === "/api/bikes/b1") return json(bike);
    return json({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("new bike", () => {
  const routes = (
    <>
      <Route path="/customers/:customerId/bikes/new" element={<NewBikePage />} />
      <Route path="/bikes/:bikeId" element={<p>BIKE PAGE</p>} />
    </>
  );

  it("creates the bike for the customer and opens it, leaving identifier null when empty", async () => {
    renderAt("/customers/c1/bikes/new", routes);
    fireEvent.change(screen.getByLabelText("Marca"), { target: { value: "Venzo" } });
    fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: "Urban" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar bici" }));

    expect(await screen.findByText("BIKE PAGE")).toBeTruthy();
    expect(bodyOf(fetchMock, "POST", "/api/bikes")).toEqual({ customerId: "c1", brand: "Venzo", model: "Urban", identifier: null });
  });

  it("rejects a missing model without sending a request", async () => {
    renderAt("/customers/c1/bikes/new", routes);
    fireEvent.change(screen.getByLabelText("Marca"), { target: { value: "Venzo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar bici" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/modelo/i);
    expect(fetchMock.mock.calls.some(([u, i]) => u === "/api/bikes" && i?.method === "POST")).toBe(false);
  });
});

describe("edit bike", () => {
  const routes = (
    <>
      <Route path="/bikes/:bikeId/edit" element={<EditBikePage />} />
      <Route path="/bikes/:bikeId" element={<p>BIKE PAGE</p>} />
    </>
  );

  it("starts with the current values and never sends customerId", async () => {
    renderAt("/bikes/b1/edit", routes);
    expect(await screen.findByDisplayValue("Oxford")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Identificador"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar bici" }));

    expect(await screen.findByText("BIKE PAGE")).toBeTruthy();
    expect(bodyOf(fetchMock, "PATCH", "/api/bikes/b1")).toEqual({ brand: "Oxford", model: "Rutero", identifier: null });
  });
});
