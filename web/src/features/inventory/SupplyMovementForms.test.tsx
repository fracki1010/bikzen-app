// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdjustForm, PurchaseForm } from "./SupplyMovementForms";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json({ id: "m1" }, 201);
    return json([]);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function postsTo(url: string) {
  return fetchMock.mock.calls.filter(([u, init]) => u === url && init?.method === "POST");
}

describe("purchase form", () => {
  it("records quantity and total paid in cents, then reports the save", async () => {
    const onSaved = vi.fn();
    renderWithClient(<PurchaseForm supplyId="p1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "15,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar compra" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const [, init] = postsTo("/api/supplies/p1/purchases")[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ quantity: 10, totalCostCents: 1500, supplier: null, paidFromCash: false });
  });

  it("sends the supplier and the pay-from-caja choice", async () => {
    const onSaved = vi.fn();
    renderWithClient(<PurchaseForm supplyId="p1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "6,00" } });
    fireEvent.change(screen.getByLabelText("Proveedor (opcional)"), { target: { value: " Proveedor Centro " } });
    fireEvent.click(screen.getByLabelText("Pagado desde la caja"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar compra" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const [, init] = postsTo("/api/supplies/p1/purchases")[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      quantity: 2,
      totalCostCents: 600,
      supplier: "Proveedor Centro",
      paidFromCash: true,
    });
  });

  it("accepts a fractional purchase quantity written with a comma", async () => {
    const onSaved = vi.fn();
    renderWithClient(<PurchaseForm supplyId="p1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "0,5" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "15,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar compra" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("Compra registrada"));
    const [, init] = postsTo("/api/supplies/p1/purchases")[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ quantity: 0.5 });
  });

  it("rejects a total that is not money without sending a request", async () => {
    const onSaved = vi.fn();
    renderWithClient(<PurchaseForm supplyId="p1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Cantidad comprada"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Total pagado"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar compra" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/total/i);
    expect(postsTo("/api/supplies/p1/purchases")).toHaveLength(0);
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe("adjustment form", () => {
  it("records a negative adjustment with its reason", async () => {
    const onSaved = vi.fn();
    renderWithClient(<AdjustForm supplyId="p1" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "-2" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "breakage" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ajuste" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const [, init] = postsTo("/api/supplies/p1/adjustments")[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ quantity: -2, reason: "breakage" });
  });

  it("rejects a zero quantity and a missing reason without sending a request", async () => {
    renderWithClient(<AdjustForm supplyId="p1" onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ajuste" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/cantidad/i);

    fireEvent.change(screen.getByLabelText("Cantidad del ajuste"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar ajuste" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/motivo/i);
    expect(postsTo("/api/supplies/p1/adjustments")).toHaveLength(0);
  });
});
