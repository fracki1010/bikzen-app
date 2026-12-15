// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { CajaDetail, CajaScreen } from "./CajaScreen";
import { PuestoScreen } from "./PuestoScreen";

const closed = { id: "s1", status: "closed", openedAt: "2026-03-05T12:00:00.000Z", openingCents: 1000, closedAt: "2026-03-05T20:00:00.000Z", countedCents: 5000, expectedCents: 5500, differenceCents: -500 };
const open = { id: "s2", status: "open", openedAt: "2026-03-06T12:00:00.000Z", openingCents: 2000, closedAt: null, countedCents: null, expectedCents: null, differenceCents: null };

const DETAIL = {
  session: closed,
  salesByMethod: { cash: 3000, mercadopago: 1500, account: 700 },
  sales: [{ id: "a", paymentMethod: "cash", totalCents: 3000, createdAt: "2026-03-05T13:00:00.000Z" }],
  expenses: [{ id: "e", amountCents: 250, createdAt: "2026-03-05T14:00:00.000Z" }],
  customerPayments: [{ id: "p", amountCents: 900, method: "transfer", createdAt: "2026-03-05T15:00:00.000Z" }],
};

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function stub(sessions: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/api/cash/sessions")) return json(sessions);
      if (url.includes("/api/cash/sessions/")) return json(DETAIL);
      if (url.includes("/api/cash")) return json(null);
      return json([]);
    }),
  );
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/caja" element={<CajaScreen />} />
          <Route path="/caja/:id" element={<CajaDetail />} />
          <Route path="/puesto" element={<PuestoScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Caja", () => {
  it("lists sessions as links with status and difference, above the cash panel", async () => {
    stub([open, closed]);
    renderAt("/caja");
    const links = await screen.findAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/caja/s2", "/caja/s1"]);
    expect(links[0]?.textContent).toContain("Abierta");
    expect(links[1]?.textContent).toContain("Cerrada");
    expect(links[1]?.textContent).toContain("05/03/2026");
    expect(links[1]?.textContent).toContain("Diferencia");
    expect(screen.getByRole("region", { name: "Caja" })).toBeTruthy();
  });

  it("shows an empty state when there are no sessions", async () => {
    stub([]);
    renderAt("/caja");
    expect(await screen.findByText("Todavía no hay sesiones de caja.")).toBeTruthy();
  });

  it("shows totals by method and the session lists in the detail", async () => {
    stub([closed]);
    renderAt("/caja/s1");
    const totals = await screen.findByRole("region", { name: "Ventas por forma de pago" });
    expect(within(totals).getByText("Efectivo")).toBeTruthy();
    expect(within(totals).getByText("Mercado Pago")).toBeTruthy();
    expect(within(totals).getByText("A cuenta")).toBeTruthy();
    expect(within(totals).getByText("$ 30,00")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Lista de ventas" })).getByText("$ 30,00")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Lista de egresos" })).getByText("$ 2,50")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Lista de cobros" })).getByText("$ 9,00")).toBeTruthy();
    expect(screen.getByText("Diferencia")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Caja/ }).getAttribute("href")).toBe("/caja");
  });

  it("no longer renders the cash panel on the counter", async () => {
    stub([]);
    renderAt("/puesto");
    await screen.findByRole("region", { name: "Cobro" });
    expect(screen.queryByRole("region", { name: "Caja" })).toBeNull();
  });
});
