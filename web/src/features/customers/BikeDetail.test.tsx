// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { BikeDetail } from "./BikeDetail";
import { todayArg } from "../../lib/dateRanges";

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

  it("opens a drawer to register a new job for this bike", async () => {
    renderBike();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar trabajo" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("heading", { name: "Registrar trabajo" })).toBeTruthy();
  });

  it("filters the history with quick periods and shows the range inputs only for Rango", async () => {
    const today = todayArg();
    const oldJob = { ...jobs[0], id: "old", date: "2020-01-15" };
    const todayJob = { ...jobs[0], id: "today", date: today, lines: [{ name: "Frenos", salePriceCents: 1000 }] };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/bikes/b1") return json(bike);
        if (url === "/api/bikes/b1/jobs") return json([oldJob, todayJob]);
        return json([]);
      }),
    );

    renderBike();
    const history = await screen.findByRole("list", { name: "Historial de trabajos" });
    expect(within(history).getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByLabelText("Desde")).toBeNull();

    const period = screen.getByRole("group", { name: "Período" });
    fireEvent.click(within(period).getByRole("button", { name: "Hoy" }));
    expect(within(history).getAllByRole("link")).toHaveLength(1);
    expect(within(history).getByText("Frenos")).toBeTruthy();

    fireEvent.click(within(period).getByRole("button", { name: "Rango" }));
    expect(screen.getByLabelText("Desde")).toBeTruthy();
    expect(screen.getByLabelText("Hasta")).toBeTruthy();
  });
});
