// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { CajaDetail, CajaScreen, MovementsScreen, SessionsScreen } from "./CajaScreen";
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
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/caja" element={<CajaScreen />} />
          <Route path="/caja/movimientos" element={<MovementsScreen />} />
          <Route path="/caja/cajas" element={<SessionsScreen />} />
          <Route path="/caja/:id" element={<CajaDetail />} />
          <Route path="/puesto" element={<PuestoScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openClosing = async () => fireEvent.click(await screen.findByRole("button", { name: "Cerrar caja" }));

describe("Caja", () => {
  it("lists sessions as links with status and difference, on their own screen", async () => {
    stub([open, closed]);
    renderAt("/caja/cajas");
    const links = await within(screen.getByRole("region", { name: "Sesiones de caja" })).findAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/caja/s2", "/caja/s1"]);
    expect(links[0]?.textContent).toContain("Abierta");
    expect(links[1]?.textContent).toContain("Cerrada");
    expect(links[1]?.textContent).toContain("05/03/2026");
    expect(links[1]?.textContent).toContain("Diferencia");
    expect(screen.queryByRole("region", { name: "Caja" })).toBeNull();
  });

  it("shows an empty state when there are no sessions", async () => {
    stub([]);
    renderAt("/caja/cajas");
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
    expect(screen.getByRole("link", { name: /Cajas/ }).getAttribute("href")).toBe("/caja/cajas");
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

    await openClosing();
    const input = screen.getByLabelText("Contar el efectivo");
    fireEvent.change(input, { target: { value: "47,50" } });
    expect(screen.getByText("Faltan $ 9,00")).toBeTruthy();
    fireEvent.change(input, { target: { value: "56,50" } });
    expect(screen.getByText("Cuadra con lo esperado.")).toBeTruthy();
  });

  const openCash = { session: open, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 2000 };

  function stubOpenCash(timeline: unknown[] = []) {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.endsWith("/api/cash/current")) return json(openCash);
        if (url.endsWith("/api/cash/sessions/s2")) return json({ ...DETAIL, session: open, timeline, totalsByMethod: { cash: 3000 } });
        if (url.includes("/api/cash/sessions")) return json({ items: [open], nextCursor: null });
        return json([]);
      }),
    );
    return urls;
  }

  it("keeps Caja to the open cash and three entries, and asks for the count only in the closing drawer", async () => {
    const urls = stubOpenCash();
    renderAt("/caja");
    const fields = ["Contar el efectivo", "Transferencia (opcional)", "Mercado Pago (opcional)", "Cheque (opcional)", "Otro (opcional)", "Nota de cierre (opcional)"];
    await screen.findByRole("button", { name: "Cerrar caja" });
    for (const label of fields) expect(screen.queryByLabelText(label), label).toBeNull();
    const entries = within(screen.getByRole("list", { name: "Consultas de caja" })).getAllByRole("link");
    expect(entries.map((link) => link.getAttribute("href"))).toEqual(["/caja/ventas", "/caja/movimientos", "/caja/cajas"]);
    expect(screen.queryByLabelText("Período")).toBeNull();
    expect(urls.some((url) => url.includes("/api/cash/sessions"))).toBe(false);

    await openClosing();
    const dialog = within(screen.getByRole("dialog", { name: "Cerrar caja" }));
    for (const label of fields) expect(dialog.getByLabelText(label), label).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("Contar el efectivo"), { target: { value: "20" } });
    fireEvent.click(dialog.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Dismissing it by mistake does not lose the count, and closes nothing.
    await openClosing();
    expect((screen.getByLabelText("Contar el efectivo") as HTMLInputElement).value).toBe("20");
    expect(urls.some((url) => url.endsWith("/api/cash/close"))).toBe(false);
  });

  it("lists every movement of the open cash by Argentine day, newest first, with the totals above", async () => {
    const row = { method: "cash", user: "Franco", source: null, origin: "cash", kind: "adjustment", amountCents: 100 };
    stubOpenCash([
      { ...row, id: "m1", createdAt: "2026-03-06T13:00:00.000Z", description: "Primero" },
      // 01:30Z of the 7th is 22:30 of the 6th in Argentina.
      { ...row, id: "m2", createdAt: "2026-03-07T01:30:00.000Z", description: "Segundo" },
      { ...row, id: "m3", createdAt: "2026-03-07T13:00:00.000Z", description: "Tercero" },
    ]);
    renderAt("/caja/movimientos");

    const section = await screen.findByRole("region", { name: "Movimientos" });
    expect(within(section).getAllByRole("list").map((list) => list.getAttribute("aria-label"))).toEqual([
      "Totales por medio de pago",
      "Movimientos del 07/03/2026",
      "Movimientos del 06/03/2026",
    ]);
    const names = (day: string) =>
      within(screen.getByRole("list", { name: `Movimientos del ${day}` })).getAllByRole("listitem").map((item) => /Primero|Segundo|Tercero/.exec(item.textContent ?? "")?.[0]);
    expect(screen.getByRole("list", { name: "Totales por medio de pago" }).textContent).toContain("3 operaciones");
    expect(names("07/03/2026")).toEqual(["Tercero"]);
    expect(names("06/03/2026")).toEqual(["Segundo", "Primero"]);
    expect(screen.queryByLabelText("Período")).toBeNull();
  });

  it("filters the movements and their totals by today, in Argentine time", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-07T02:00:00.000Z") });
    try {
      const row = { user: null, source: null, origin: "cash", kind: "adjustment", description: null };
      stubOpenCash([
        { ...row, id: "m1", method: "cash", amountCents: 700, createdAt: "2026-03-05T13:00:00.000Z" },
        // A transfer from the day before, cancelled today: only the cancellation is of today.
        { ...row, id: "m4", method: "transfer", kind: "sale", amountCents: 900, createdAt: "2026-03-05T14:00:00.000Z" },
        // The rest is the 6th in Argentina, like now (23:00).
        { ...row, id: "m2", method: "cash", amountCents: 500, createdAt: "2026-03-06T13:00:00.000Z" },
        { ...row, id: "m5", method: "transfer", kind: "cancellation", amountCents: -900, createdAt: "2026-03-06T14:00:00.000Z" },
        { ...row, id: "m3", method: "cash", amountCents: -200, createdAt: "2026-03-07T01:30:00.000Z" },
      ]);
      renderAt("/caja/movimientos");
      fireEvent.click(await screen.findByRole("button", { name: "Hoy" }));
      expect(screen.getByRole("list", { name: "Totales por medio de pago" }).textContent).toContain("+ $ 3,00");
      expect(screen.getByRole("list", { name: "Totales por medio de pago" }).textContent).toContain("− $ 9,00");
      expect(within(screen.getByRole("list", { name: "Movimientos del 06/03/2026" })).getAllByRole("listitem")).toHaveLength(3);
      expect(screen.queryByRole("list", { name: "Movimientos del 05/03/2026" })).toBeNull();
      vi.setSystemTime(new Date("2026-03-08T15:00:00.000Z"));
      fireEvent.click(screen.getByRole("button", { name: "Toda la caja" }));
      expect(screen.getByRole("list", { name: "Movimientos del 05/03/2026" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
      expect(screen.getByText("Sin movimientos hoy.")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows what came in by each other payment method in Caja", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      json(url.endsWith("/api/cash/current") ? { ...openCash, expectedByMethod: { transfer: 120000, mercadopago: 0, check: 35000, other: 500 } } : [])));
    renderAt("/caja");
    const items = within(await screen.findByRole("list", { name: "Cobrado por otros medios" })).getAllByRole("listitem");
    expect(items.map((item) => item.textContent?.replace(/\s/g, " "))).toEqual(["Transferencia$ 1.200,00", "Mercado Pago$ 0,00", "Cheque$ 350,00", "Otro$ 5,00"]);
  });

  it("shows a long history whole", async () => {
    const row = { method: "cash", user: null, source: null, origin: "cash", kind: "adjustment", amountCents: 100, createdAt: "2026-03-06T13:00:00.000Z" };
    stubOpenCash(Array.from({ length: 120 }, (_, i) => ({ ...row, id: `m${i}` })));
    renderAt("/caja/movimientos");
    expect(within(await screen.findByRole("list", { name: "Movimientos del 06/03/2026" })).getAllByRole("listitem")).toHaveLength(120);
  });

  it("says the cash is closed in Movimientos and leads to Cajas", async () => {
    stub([closed]);
    renderAt("/caja/movimientos");
    expect(await screen.findByText(/La caja está cerrada/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver cajas" }).getAttribute("href")).toBe("/caja/cajas");
  });

  it("says when the movements cannot be loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.endsWith("/api/cash/current") ? json(openCash) : new Response("{}", { status: 500 }))),
    );
    renderAt("/caja/movimientos");
    expect((await screen.findByRole("alert")).textContent).toBe("No se pudieron cargar los movimientos.");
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
    await openClosing();
    fireEvent.change(screen.getByLabelText("Contar el efectivo"), { target: { value: String(countedCents / 100) } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cierre" }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(`Contado $ ${countedCents / 100},00, esperado $ 55,00`);
    expect(status.textContent).toContain(text);
  });

  it("sends the checked methods and the note when closing, and leaves out what was not checked", async () => {
    const current = { session: open, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 5500, expectedByMethod: { transfer: 120000, mercadopago: 0 } };
    const bodies: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          bodies.push(JSON.parse(String(init.body)));
          return json({ ...closed, countedCents: 5500, differenceCents: 0 });
        }
        if (url.endsWith("/api/cash/current")) return json(current);
        if (url.includes("/api/cash/sessions")) return json({ items: [], nextCursor: null });
        return json([]);
      }),
    );
    renderAt("/caja");
    await openClosing();
    fireEvent.change(screen.getByLabelText("Contar el efectivo"), { target: { value: "55" } });
    const transfer = screen.getByLabelText("Transferencia (opcional)");
    fireEvent.change(transfer, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cierre" }));
    expect(screen.getByRole("alert").textContent).toContain("Transferencia");
    expect(bodies).toHaveLength(0);

    fireEvent.change(transfer, { target: { value: "1000,00" } });
    expect(screen.getByText("Faltan $ 200,00")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nota de cierre (opcional)"), { target: { value: " Faltó cambio " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cierre" }));
    await screen.findByRole("status");
    expect(bodies).toEqual([{ countedCents: 5500, methodCounts: { transfer: 100000 }, note: "Faltó cambio" }]);
  });

  it("does not carry a count or a note to the next session when another device closed this one", async () => {
    const current = { session: open, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 0, expectedByMethod: { transfer: 0, mercadopago: 0 } };
    let isOpen = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST" && url.endsWith("/api/cash/close")) {
          isOpen = false;
          return new Response(JSON.stringify({ code: "CASH_CLOSED", message: "Closed" }), { status: 409 });
        }
        if (init?.method === "POST") {
          isOpen = true;
          return json({ id: "s3" });
        }
        if (url.endsWith("/api/cash/current")) return json(isOpen ? current : null);
        if (url.includes("/api/cash/sessions")) return json({ items: [], nextCursor: null });
        return json([]);
      }),
    );
    const client = renderAt("/caja").client;
    await openClosing();
    fireEvent.change(screen.getByLabelText("Contar el efectivo"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Transferencia (opcional)"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("Nota de cierre (opcional)"), { target: { value: "Vieja" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cierre" }));
    await screen.findByRole("alert");
    await client.invalidateQueries();
    fireEvent.click(await screen.findByRole("button", { name: "Abrir caja" }));
    // The drawer of the previous closing does not come back on its own.
    expect(screen.queryByRole("dialog")).toBeNull();
    await openClosing();
    expect(((await screen.findByLabelText("Transferencia (opcional)")) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Nota de cierre (opcional)") as HTMLTextAreaElement).value).toBe("");
  });

  it("does not reopen the drawer, or keep its count, when another device closed the cash and opened a new one", async () => {
    let session: typeof open | null = open;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/api/cash/current")) {
          return json(session && { session, cashSalesCents: 0, cashPaymentsCents: 0, expensesCents: 0, adjustmentsCents: 0, expectedCents: 0 });
        }
        if (url.includes("/api/cash/sessions")) return json({ items: [], nextCursor: null });
        return json([]);
      }),
    );
    const client = renderAt("/caja").client;
    await openClosing();
    fireEvent.change(screen.getByLabelText("Contar el efectivo"), { target: { value: "20" } });

    session = null;
    await client.invalidateQueries();
    await screen.findByRole("button", { name: "Abrir caja" });
    session = { ...open, id: "s3" };
    await client.invalidateQueries();
    await screen.findByRole("button", { name: "Cerrar caja" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await openClosing();
    expect((screen.getByLabelText("Contar el efectivo") as HTMLInputElement).value).toBe("");
  });

  it("shows who opened and closed, the check of each method, the note and the origin of each movement", async () => {
    const row = { createdAt: "2026-03-05T13:00:00.000Z", method: "cash", user: "Franco", description: null, source: null, kind: "debt_payment", amountCents: 100 };
    const session = {
      ...closed,
      openedBy: "Franco",
      closedBy: "Ana",
      closingNote: "Faltó cambio",
      methodCounts: [
        { method: "transfer", expectedCents: 120000, countedCents: 100000, differenceCents: -20000 },
        { method: "mercadopago", expectedCents: 0, countedCents: null, differenceCents: null },
      ],
    };
    const timeline = ["counter", "debts", "stock", "cash", null].map((origin, i) => ({ ...row, id: `m${i}`, origin }));
    vi.stubGlobal("fetch", vi.fn(async () => json({ ...DETAIL, session, timeline, totalsByMethod: { cash: 500 } })));
    renderAt("/caja/s1");

    const summary = await screen.findByRole("region", { name: "Resumen de la sesión" });
    expect(summary.textContent).toMatch(/Apertura .* · Franco.*Cierre .* · Ana/);
    expect(within(summary).getByText("Faltó cambio")).toBeTruthy();
    const checks = within(within(summary).getByRole("list", { name: "Cierre por medio de pago" })).getAllByRole("listitem");
    expect(checks.map((check) => check.textContent)).toEqual([
      "TransferenciaRecibido $ 1.000,00 · Esperado $ 1.200,00Faltan $ 200,00",
      "Mercado PagoEsperado $ 0,00Sin verificar",
    ]);
    const rows = within(screen.getByRole("list", { name: "Lista de movimientos" })).getAllByRole("listitem");
    ["Desde Puesto", "Desde Deudas", "Desde Stock", "Desde Caja", "Origen sin registrar"].forEach((text, i) => expect(rows[i]?.textContent).toContain(text));
  });

  it("does not invent who opened or how other methods closed in an older session", async () => {
    stub([closed]);
    renderAt("/caja/s1");
    const summary = await screen.findByRole("region", { name: "Resumen de la sesión" });
    expect(within(summary).getByText(/Cierre .* · Sin usuario/)).toBeTruthy();
    expect(within(summary).queryByRole("list", { name: "Cierre por medio de pago" })).toBeNull();
    expect(within(summary).queryByText("Nota de cierre")).toBeNull();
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
      renderAt("/caja/cajas");
      const period = (await screen.findByLabelText("Período")) as HTMLSelectElement;
      expect(period.value).toBe("Todas");
      expect(urls.at(-1)).toMatch(/\/api\/cash\/sessions$/);
      expect(screen.queryByLabelText("Desde")).toBeNull();
      const range = async (label: string) => {
        const before = urls.length;
        fireEvent.change(period, { target: { value: label } });
        await waitFor(() => expect(urls.length).toBeGreaterThan(before));
        expect(period.value).toBe(label);
        return urls.at(-1) ?? "";
      };
      expect(await range("Hoy")).toContain("from=2026-03-15&to=2026-03-15");
      expect(await range("Ayer")).toContain("from=2026-03-14&to=2026-03-14");
      expect(await range("Este mes")).toContain("from=2026-03-01&to=2026-03-15");
      expect(await range("Mes pasado")).toContain("from=2026-02-01&to=2026-02-28");
      expect(await range("Últimos 90 días")).toContain("from=2025-12-15&to=2026-03-15");
      // The dates appear only for a custom period, and start from the one on screen.
      expect(screen.queryByLabelText("Desde")).toBeNull();
      fireEvent.change(period, { target: { value: "Personalizado" } });
      fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-03-10" } });
      await waitFor(() => expect(urls.at(-1)).toContain("from=2026-03-10&to=2026-03-15"));
    } finally {
      vi.useRealTimers();
    }
  });
});
