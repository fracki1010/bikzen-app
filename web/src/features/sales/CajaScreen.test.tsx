// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  adjustments: [],
};

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function stub(sessions: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/api/cash/sessions?") || url.endsWith("/api/cash/sessions")) return json({ items: sessions, nextCursor: null });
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
    const links = await within(screen.getByRole("region", { name: "Sesiones de caja" })).findAllByRole("link");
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

  it("lists every movement with its data, and opens the sale, the job or the customer", async () => {
    const row = { createdAt: "2026-03-05T13:00:00.000Z", method: "cash", user: "Franco", description: null, source: null };
    const detail = {
      ...DETAIL,
      sales: [{ ...DETAIL.sales[0], lines: [{ name: "Cámara 29", quantity: 2, totalCents: 3000 }] }],
      timeline: [
        { ...row, id: "a:cash", kind: "sale", description: "Cámara 29", amountCents: 3000, source: { type: "sale", id: "a" } },
        { ...row, id: "j:transfer", kind: "job", method: "transfer", amountCents: 1500, source: { type: "job", id: "j1" } },
        { ...row, id: "p", kind: "debt_payment", description: "Ana", amountCents: 900, source: { type: "customer", id: "c1" } },
        { ...row, id: "x", kind: "adjustment", description: "Propina", amountCents: -250, user: null },
      ],
      totalsByMethod: { cash: 3650, transfer: 1500 },
    };
    vi.stubGlobal("fetch", vi.fn(async () => json(detail)));
    renderAt("/caja/s1");

    const rows = within(await screen.findByRole("list", { name: "Lista de movimientos" })).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    const hour = new Date(row.createdAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });
    for (const text of ["Venta", "Cámara 29", hour, "Efectivo", "Franco", "+ $ 30,00"]) expect(rows[0]?.textContent).toContain(text);
    expect(within(rows[1]!).getByRole("link").getAttribute("href")).toBe("/jobs/j1");
    expect(rows[2]?.textContent).toContain("Ana");
    expect(within(rows[2]!).getByRole("link").getAttribute("href")).toBe("/customers/c1");
    for (const text of ["Ajuste", "Propina", "Sin usuario", "− $ 2,50"]) expect(rows[3]?.textContent).toContain(text);
    expect(within(rows[3]!).queryByRole("button")).toBeNull();
    const totals = within(screen.getByRole("list", { name: "Totales por medio de pago" })).getAllByRole("listitem");
    expect(totals.map((total) => total.textContent)).toEqual(["Efectivo3 operaciones+ $ 36,50", "Transferencia1 operación+ $ 15,00"]);

    fireEvent.click(within(rows[0]!).getByRole("button"));
    const dialog = screen.getByRole("dialog", { name: "Detalle de la venta" });
    expect(within(dialog).getByText("2 × Cámara 29")).toBeTruthy();
  });

  it("no longer renders the cash panel on the counter", async () => {
    stub([]);
    renderAt("/puesto");
    await screen.findByRole("region", { name: "Cobro" });
    expect(screen.queryByRole("region", { name: "Caja" })).toBeNull();
  });

  it("shows every line of the expected cash and previews the difference while counting", async () => {
    const current = { session: open, cashSalesCents: 3000, cashPaymentsCents: 900, expensesCents: 250, expectedCents: 5650 };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/api/cash/current")) return json(current);
        if (url.endsWith("/api/cash/sessions")) return json({ items: [open], nextCursor: null });
        return json([]);
      }),
    );
    renderAt("/caja");

    const breakdown = await screen.findByRole("list", { name: "Desglose de caja" });
    expect(within(breakdown).getByText("Cobros de deuda en efectivo")).toBeTruthy();
    expect(within(breakdown).getByText("+ $ 9,00")).toBeTruthy();
    expect(within(breakdown).getByText("− $ 2,50")).toBeTruthy();

    const input = screen.getByLabelText("Contar el efectivo");
    fireEvent.change(input, { target: { value: "47,50" } });
    expect(screen.getByText("Faltan $ 9,00")).toBeTruthy();
    fireEvent.change(input, { target: { value: "56,50" } });
    expect(screen.getByText("Cuadra con lo esperado.")).toBeTruthy();
  });

  it("filters the session list by status and asks the API for that status", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/cash/sessions")) return json({ items: url.includes("status=closed") ? [closed] : [open, closed], nextCursor: null });
      return json(null);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAt("/caja");
    await screen.findAllByRole("link");
    fireEvent.click(screen.getByRole("button", { name: "Cerradas" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("status=closed"))).toBe(true));
    expect((await within(screen.getByRole("region", { name: "Sesiones de caja" })).findAllByRole("link")).map((l) => l.getAttribute("href"))).toEqual(["/caja/s1"]);
  });

  it("registers an adjustment with its direction, amount and reason", async () => {
    const current = { session: open, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 2000 };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json({ id: "adj" });
      if (url.endsWith("/api/cash/current")) return json(current);
      if (url.includes("/api/cash/sessions")) return json({ items: [open], nextCursor: null });
      return json([]);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAt("/caja");
    fireEvent.click(await screen.findByRole("button", { name: "Registrar ajuste" }));
    const form = await screen.findByRole("form", { name: "Registrar ajuste" });
    fireEvent.click(within(form).getByRole("radio", { name: "Egreso" }));
    fireEvent.change(within(form).getByLabelText("Monto"), { target: { value: "15" } });
    fireEvent.click(within(form).getByRole("button", { name: "Propina" }));
    fireEvent.click(within(form).getByRole("button", { name: "Registrar ajuste" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) => url === "/api/cash/adjustments" && init?.method === "POST")).toBe(true));
    const post = fetchMock.mock.calls.find(([url, init]) => url === "/api/cash/adjustments" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ direction: "out", amountCents: 1500, reason: "Propina" });
  });

  it("does not save an adjustment without a reason", async () => {
    const current = { session: open, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 2000 };
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.endsWith("/api/cash/current")) return json(current);
      if (url.includes("/api/cash/sessions")) return json({ items: [open], nextCursor: null });
      return json([]);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAt("/caja");
    fireEvent.click(await screen.findByRole("button", { name: "Registrar ajuste" }));
    const form = await screen.findByRole("form", { name: "Registrar ajuste" });
    fireEvent.change(within(form).getByLabelText("Monto"), { target: { value: "15" } });
    fireEvent.change(within(form).getByLabelText("Motivo personalizado"), { target: { value: "   " } });
    fireEvent.click(within(form).getByRole("button", { name: "Registrar ajuste" }));
    expect(within(form).getByRole("alert").textContent).toBe("Elegí un motivo o escribí uno.");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it.each([
    [-500, "Faltan $ 5,00"],
    [500, "Sobran $ 5,00"],
    [0, "Cuadra con lo esperado."],
  ])("shows counted, expected and the difference in words after closing (%i)", async (differenceCents, text) => {
    const current = { session: open, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 5500 };
    const countedCents = 5500 + differenceCents;
    let isClosed = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          isClosed = true;
          return json({ ...closed, countedCents, differenceCents });
        }
        if (url.endsWith("/api/cash/current")) return json(isClosed ? null : current);
        if (url.includes("/api/cash/sessions")) return json({ items: [], nextCursor: null });
        return json([]);
      }),
    );
    renderAt("/caja");
    fireEvent.change(await screen.findByLabelText("Contar el efectivo"), { target: { value: String(countedCents / 100) } });
    fireEvent.click(screen.getByRole("button", { name: "Cerrar caja" }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(`Contado $ ${countedCents / 100},00, esperado $ 55,00`);
    expect(status.textContent).toContain(text);
  });

  it("fills the date range from the quick presets in Argentina time", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-03-15T15:00:00Z"));
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(String(url));
        if (url.includes("/api/cash/sessions")) return json({ items: [], nextCursor: null });
        return json(null);
      }),
    );
    try {
      renderAt("/caja");
      await screen.findByRole("group", { name: "Rangos rápidos" });
      const range = async (label: string) => {
        fireEvent.click(screen.getByRole("button", { name: label }));
        await waitFor(() => expect(urls.at(-1)).toContain("from="));
        return urls.at(-1) ?? "";
      };
      expect(await range("Hoy")).toContain("from=2026-03-15&to=2026-03-15");
      expect(await range("Ayer")).toContain("from=2026-03-14&to=2026-03-14");
      expect(await range("Este mes")).toContain("from=2026-03-01&to=2026-03-15");
      expect(await range("Mes pasado")).toContain("from=2026-02-01&to=2026-02-28");
      expect(await range("Últimos 90 días")).toContain("from=2025-12-15&to=2026-03-15");
    } finally {
      vi.useRealTimers();
    }
  });
});
