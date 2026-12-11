// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { AdjustPage, PurchasePage } from "./SupplyMovementForms";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/stock/:supplyId/purchase" element={<PurchasePage />} />
          <Route path="/stock/:supplyId/adjust" element={<AdjustPage />} />
          <Route path="/stock/:supplyId" element={<p>SUPPLY PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function postsTo(fetchMock: ReturnType<typeof vi.fn>, url: string) {
  return fetchMock.mock.calls.filter(([u, i]) => u === url && i?.method === "POST");
}

function bodyOf(fetchMock: ReturnType<typeof vi.fn>, url: string) {
  const call = postsTo(fetchMock, url)[0];
  if (!call) throw new Error(`No POST ${url}`);
  return JSON.parse(call[1].body);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json({ id: "m1" }, 201);
    return json({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("purchase", () => {
  it("records quantity and total paid in cents, then returns to the supply", async () => {
    renderAt("/stock/p1/purchase");
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "15.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar compra" }));

    expect(await screen.findByText("SUPPLY PAGE")).toBeTruthy();
    expect(bodyOf(fetchMock, "/api/supplies/p1/purchases")).toEqual({ quantity: 10, totalCostCents: 1500 });
  });

  it("rejects a total that is not money without sending a request", async () => {
    renderAt("/stock/p1/purchase");
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar compra" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/total/i);
    expect(postsTo(fetchMock, "/api/supplies/p1/purchases")).toHaveLength(0);
  });
});

describe("adjust stock", () => {
  it("records a negative adjustment with its reason", async () => {
    renderAt("/stock/p1/adjust");
    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "-2" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "breakage" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ajuste" }));

    expect(await screen.findByText("SUPPLY PAGE")).toBeTruthy();
    expect(bodyOf(fetchMock, "/api/supplies/p1/adjustments")).toEqual({ quantity: -2, reason: "breakage" });
  });

  it("rejects a zero quantity and a missing reason without sending a request", async () => {
    renderAt("/stock/p1/adjust");
    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ajuste" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/cantidad/i);
    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ajuste" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/motivo/i);
    expect(postsTo(fetchMock, "/api/supplies/p1/adjustments")).toHaveLength(0);
  });
});
