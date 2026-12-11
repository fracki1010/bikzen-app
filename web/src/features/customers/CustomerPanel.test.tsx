// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { CustomerPanel } from "./CustomerPanel";
import { JobForm } from "./JobForm";

const customers = [{ id: "c1", name: "Ana Pérez", phone: "3511234567", active: true }];
const services = [{ id: "s1", name: "Tune-up", active: true, salePriceCents: 5600 }];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url);
    if (init?.method === "POST") return json({ id: "new-job" }, 201);
    if (path.startsWith("/api/customers?q=")) return json(customers);
    if (path.startsWith("/api/services")) return json(services);
    return json([], 200);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("customer search", () => {
  it("each result links to the customer profile (AC-D1)", async () => {
    renderWithClient(<CustomerPanel />);

    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "Ana" } });
    const link = await screen.findByRole("link", { name: /Ana Pérez/ });
    expect(link.getAttribute("href")).toBe("/customers/c1");
  });
});

describe("customer list notices", () => {
  it("asks for a search before listing anything", () => {
    renderWithClient(<CustomerPanel />);
    expect(screen.getByText("Escribí un nombre o teléfono para buscar")).toBeTruthy();
  });

  it("says when no customer matches the search", async () => {
    fetchMock.mockImplementationOnce(async () => json([]));
    renderWithClient(<CustomerPanel />);

    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "zz" } });
    expect(await screen.findByText("No se encontraron clientes")).toBeTruthy();
  });
});

describe("job form", () => {
  it("registers a job for a bike with the chosen service and date (AC: job registration)", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    fireEvent.click(await screen.findByLabelText(/Tune-up/));
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar trabajo" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
    const [url, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "POST") as [string, RequestInit];
    expect(url).toBe("/api/bikes/b1/jobs");
    expect(JSON.parse(String(init.body))).toMatchObject({ serviceIds: ["s1"], date: "2026-12-10" });
  });

  it("requires at least one service before sending (AC: job without services is rejected)", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    await screen.findByLabelText(/Tune-up/);
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar trabajo" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
});
