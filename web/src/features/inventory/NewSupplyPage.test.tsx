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
  it("creates the supply with its unit, comma unit cost and starting stock", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Pastilla" } });
    fireEvent.change(screen.getByLabelText("Costo unitario"), { target: { value: "1,50" } });
    fireEvent.change(screen.getByLabelText("Stock inicial"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar insumo" }));

    expect(await screen.findByText("STOCK PAGE")).toBeTruthy();
    const [url, init] = postCalls()[0] as [string, RequestInit];
    expect(url).toBe("/api/supplies");
    expect(JSON.parse(String(init.body))).toEqual({ name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 4, salePriceCents: null });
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
