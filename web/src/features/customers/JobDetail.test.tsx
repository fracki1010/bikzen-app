// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { JobDetail } from "./JobDetail";

const job = {
  id: "j1",
  bikeId: "b1",
  date: "2026-12-01",
  notes: "Cambio de cadena",
  lines: [
    { name: "Tune-up", salePriceCents: 5600 },
    { name: "Brake bleed", salePriceCents: 4500 },
  ],
  totalSaleCents: 10100,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderJob(role: "admin" | "staff") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/jobs/j1"]}>
        <Routes>
          <Route path="/jobs/:jobId" element={<JobDetail role={role} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/jobs/j1") return json(job);
    if (url === "/api/jobs/j1/costing") return json({ id: "j1", totalCostCents: 4000, totalProfitCents: 6100 });
    return json([], 200);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("job detail", () => {
  it("shows date, services, notes and the sale total (AC-D5)", async () => {
    renderJob("staff");
    expect(await screen.findByRole("heading", { name: "Trabajo del 01/12/2026" })).toBeTruthy();
    const services = await screen.findByRole("list", { name: "Servicios" });
    expect(within(services).getByText("Tune-up")).toBeTruthy();
    expect(within(services).getByText("Brake bleed")).toBeTruthy();
    expect(screen.getByText("Cambio de cadena")).toBeTruthy();
    expect(screen.getByText(/101,00/)).toBeTruthy();
  });

  it("staff never sees cost or profit and never requests costing", async () => {
    renderJob("staff");
    await screen.findByRole("list", { name: "Servicios" });
    expect(screen.queryByText(/Costo/)).toBeNull();
    expect(screen.queryByText(/Ganancia/)).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/costing"))).toBe(false);
  });

  it("admin sees cost and profit from the costing endpoint", async () => {
    renderJob("admin");
    expect(await screen.findByText(/40,00/)).toBeTruthy();
    expect(screen.getByText(/61,00/)).toBeTruthy();
  });
});
