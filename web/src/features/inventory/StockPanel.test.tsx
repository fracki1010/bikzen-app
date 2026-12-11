// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StockPanel } from "./StockPanel";

const supplies = [{ id: "p1", name: "Pastilla", unit: "unit", unitCostCents: 150, stockQuantity: 8 }];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return json({ id: "m1" }, 201);
    if (String(url) === "/api/supplies") return json(supplies);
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

describe("stock panel", () => {
  it("shows the current stock of each supply (AC: stock list)", async () => {
    renderWithClient(<StockPanel />);

    const list = await screen.findByRole("list");
    expect(within(list).getByText("Pastilla")).toBeTruthy();
    expect(within(list).getByText("8")).toBeTruthy();
  });

  it("records a purchase with the total paid, converted to cents (AC: purchase)", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    fireEvent.change(screen.getByLabelText("Purchased quantity"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Total paid"), { target: { value: "15.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Record purchase" }));

    await waitFor(() => expect(postCalls()).toHaveLength(1));
    const [url, init] = postCalls()[0] as [string, RequestInit];
    expect(url).toBe("/api/supplies/p1/purchases");
    expect(JSON.parse(String(init.body))).toEqual({ quantity: 10, totalCostCents: 1500 });
  });

  it("requires a reason before recording an adjustment (AC: reason required)", async () => {
    renderWithClient(<StockPanel />);

    await screen.findByRole("list");
    fireEvent.change(screen.getByLabelText("Adjustment quantity"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Record adjustment" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(postCalls()).toHaveLength(0);
  });
});
