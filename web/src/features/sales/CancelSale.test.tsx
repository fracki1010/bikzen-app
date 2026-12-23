// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { CajaDetail } from "./CajaScreen";

const AT = "2026-03-06T13:00:00.000Z";
const ROW = { createdAt: AT, method: "cash", user: "Franco", amountCents: 3000 };

function detailWith({ session = "open", cancelled = false } = {}) {
  const status = cancelled ? "cancelled" : "confirmed";
  return {
    session: { id: "s2", status: session, openedAt: AT, openingCents: 2000, closedAt: null, countedCents: null, expectedCents: null, differenceCents: null },
    salesByMethod: {},
    totalsByMethod: {},
    sales: [
      { id: "a", paymentMethod: "cash", totalCents: 3000, createdAt: AT, status, lines: [{ name: "Cámara 29", quantity: 2, totalCents: 3000 }] },
      { id: "a2", paymentMethod: "cash", totalCents: 3000, createdAt: AT, status: "confirmed", lines: [] },
    ],
    timeline: [
      { ...ROW, id: "a:cash", kind: "sale", description: "Cámara 29", source: { type: "sale", id: "a" } },
      { ...ROW, id: "a2:cash", kind: "job", description: "Service", source: { type: "job", id: "j1" } },
      ...(cancelled
        ? [{ ...ROW, id: "m1", kind: "cancellation", description: "Error de carga", amountCents: -3000, source: { type: "sale", id: "a" } }]
        : []),
      { ...ROW, id: "a:transfer", kind: "sale", method: "transfer", description: "Cámara 29", source: { type: "sale", id: "a" } },
    ],
    expenses: [],
    customerPayments: [],
    adjustments: [],
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Serves the session detail; a cancel request answers `failure`, or marks the sale as cancelled.
function stubApi(options: { session?: string; cancelled?: boolean; failure?: string } = {}) {
  let cancelled = options.cancelled ?? false;
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return json(detailWith({ session: options.session, cancelled }));
    if (options.failure === "ALREADY_CANCELLED" || options.failure === "LOST_RESPONSE") cancelled = true;
    if (options.failure === "LOST_RESPONSE") throw new TypeError("Failed to fetch");
    if (options.failure) return json({ code: options.failure, message: "English message" }, 409);
    cancelled = true;
    return json({ id: "a", status: "cancelled" });
  });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/caja/s2"]}>
        <Routes>
          <Route path="/caja/:id" element={<CajaDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url, init]) => [url, JSON.parse(String(init?.body))]);
}

const movements = async () => within(await screen.findByRole("list", { name: "Lista de movimientos" })).getAllByRole("listitem");

async function openSale() {
  fireEvent.click(within((await movements())[0]!).getByRole("button"));
  return screen.getByRole("dialog", { name: "Detalle de la venta" });
}

function submitReason(dialog: HTMLElement, reason: string, button = "Anular venta") {
  fireEvent.click(within(dialog).getByRole("button", { name: button }));
  fireEvent.change(within(dialog).getByLabelText("Motivo de la anulación"), { target: { value: reason } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar anulación" }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Cancelling a sale from the cash session", () => {
  it("does not cancel without a reason", async () => {
    const posts = stubApi();
    const dialog = await openSale();
    submitReason(dialog, "   ");
    expect(within(dialog).getByRole("alert").textContent).toBe("Escribí el motivo de la anulación.");
    expect(posts()).toEqual([]);
  });

  it("cancels with the trimmed reason, then shows the sale as cancelled", async () => {
    const posts = stubApi();
    const dialog = await openSale();
    submitReason(dialog, " Error de carga ");
    expect(await within(dialog).findByText("Venta anulada")).toBeTruthy();
    expect(posts()).toEqual([["/api/sales/a/cancel", { reason: "Error de carga" }]]);
    expect(within(dialog).queryByRole("button", { name: "Anular venta" })).toBeNull();

    const rows = await movements();
    expect(rows[0]?.textContent).toContain("Anulada");
    expect(rows[1]?.textContent).not.toContain("Anulada");
    for (const text of ["Anulación", "Error de carga", "− $ 30,00"]) expect(rows[2]?.textContent).toContain(text);
    expect(rows[3]?.textContent).toContain("Anulada"); // the other part of the same split sale
    const sales = within(screen.getByRole("list", { name: "Lista de ventas" })).getAllByRole("listitem");
    expect(sales[0]?.textContent).toContain("Anulada");
    expect(sales[1]?.textContent).not.toContain("Anulada");
  });

  it("names the charged service in the charge detail", async () => {
    stubApi();
    const rows = await movements();
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Ver cobro" }));
    const items = within(screen.getByRole("dialog", { name: "Detalle del cobro" })).getByRole("list", { name: "Servicio cobrado" });
    expect(items.textContent).toBe("Service");
  });

  it("cancels a job charge from its row, which still opens the job", async () => {
    const posts = stubApi();
    const row = within((await movements())[1]!);
    expect(row.getByRole("link").getAttribute("href")).toBe("/jobs/j1");
    fireEvent.click(row.getByRole("button", { name: "Ver cobro" }));
    const dialog = screen.getByRole("dialog", { name: "Detalle del cobro" });
    submitReason(dialog, "Medio equivocado", "Anular cobro");
    await vi.waitFor(() => expect(posts()).toEqual([["/api/sales/a2/cancel", { reason: "Medio equivocado" }]]));
  });

  it("offers no cancellation in a closed session", async () => {
    stubApi({ session: "closed" });
    const dialog = await openSale();
    expect(within(dialog).queryByRole("button", { name: /Anular/ })).toBeNull();
  });

  it.each([
    ["DEBT_ALREADY_PAID", /ya pagó/],
    ["CASH_CLOSED", /caja abierta/],
    ["INTERNAL", /No se pudo anular/],
  ])("explains %s in Spanish and keeps the reason", async (failure, text) => {
    stubApi({ failure });
    const dialog = await openSale();
    submitReason(dialog, "Error de carga");
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(text);
    expect((within(dialog).getByLabelText("Motivo de la anulación") as HTMLInputElement).value).toBe("Error de carga");
  });

  it("moves the focus to the reason", async () => {
    stubApi();
    const dialog = await openSale();
    fireEvent.click(within(dialog).getByRole("button", { name: "Anular venta" }));
    expect(document.activeElement).toBe(within(dialog).getByLabelText("Motivo de la anulación"));
  });

  it.each(["ALREADY_CANCELLED", "LOST_RESPONSE"])("shows the sale as cancelled when the server already did it (%s)", async (failure) => {
    stubApi({ failure });
    const dialog = await openSale();
    submitReason(dialog, "Error de carga");
    expect(await within(dialog).findByText("Venta anulada")).toBeTruthy();
  });
});
