// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { BikeDetail } from "./BikeDetail";

const bike = {
  id: "b1",
  brand: "Oxford",
  model: "Rutero",
  identifier: "blue",
  customerId: "c1",
  customerName: "Ana Pérez",
};
const jobs = [
  {
    id: "j1",
    bikeId: "b1",
    date: "2026-12-01",
    notes: null,
    lines: [{ name: "Tune-up", salePriceCents: 5600 }],
    totalSaleCents: 5600,
  },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function renderBike() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/bikes/b1"]}>
        <Routes>
          <Route path="/bikes/:bikeId" element={<BikeDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/bikes/b1") return json(bike);
      if (url === "/api/bikes/b1/jobs") return json(jobs);
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bike detail", () => {
  it("shows brand, model and identifier (AC-D1)", async () => {
    renderBike();
    expect(await screen.findByRole("heading", { name: "Oxford Rutero" })).toBeTruthy();
    expect(screen.getByText("Cuadro #blue")).toBeTruthy();
  });

  it("links the owner to the customer profile", async () => {
    renderBike();
    const owner = await screen.findByRole("link", { name: /Ana Pérez/ });
    expect(owner.getAttribute("href")).toBe("/customers/c1");
  });

  it("lists the job history and links each job to its detail", async () => {
    renderBike();
    const history = await screen.findByRole("list", { name: "Historial de trabajos" });
    const link = await within(history).findByRole("link", { name: /01\/12\/2026/ });
    expect(link.getAttribute("href")).toBe("/jobs/j1");
    expect(within(history).getByText("Tune-up")).toBeTruthy();
  });

  it("links to registering a new job for this bike", async () => {
    renderBike();
    const register = await screen.findByRole("link", { name: "Registrar trabajo" });
    expect(register.getAttribute("href")).toBe("/bikes/b1/jobs/new");
  });
});
