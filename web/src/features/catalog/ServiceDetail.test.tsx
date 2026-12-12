// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { ServiceDetail } from "./ServiceDetail";

const staffView = { id: "s1", name: "Tune-up", salePriceCents: 5600, active: true };
const adminView = { ...staffView, costCents: 4000, profitCents: 1600, marginPercent: 40 };

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function renderService(role: "admin" | "staff") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/services/s1"]}>
        <Routes>
          <Route path="/services/:serviceId" element={<ServiceDetail role={role} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => json(url === "/api/services/s1" ? (currentView ?? staffView) : {})),
  );
});

let currentView: Record<string, unknown> | null = null;

afterEach(() => {
  cleanup();
  currentView = null;
  vi.unstubAllGlobals();
});

describe("service detail", () => {
  it("staff sees name and sale price, with no cost, profit or margin (AC-D3)", async () => {
    currentView = staffView;
    renderService("staff");
    expect(await screen.findByRole("heading", { name: "Tune-up" })).toBeTruthy();
    expect(screen.getByText(/56,00/)).toBeTruthy();
    expect(screen.queryByText(/Cost/)).toBeNull();
    expect(screen.queryByText(/Profit/)).toBeNull();
    expect(screen.queryByText(/Margin/)).toBeNull();
  });

  it("admin also sees cost, profit and margin", async () => {
    currentView = adminView;
    renderService("admin");
    expect(await screen.findByText(/40,00/)).toBeTruthy();
    expect(screen.getByText(/16,00/)).toBeTruthy();
    expect(screen.getByText(/40%/)).toBeTruthy();
  });

  it("shows the base client description when the service has one", async () => {
    currentView = { ...staffView, description: "Engrase de cadena y ajuste de frenos" };
    renderService("staff");
    expect(await screen.findByText("Descripción para el cliente")).toBeTruthy();
    expect(screen.getByText("Engrase de cadena y ajuste de frenos")).toBeTruthy();
  });

  it("hides the description section when the service has none", async () => {
    currentView = { ...staffView, description: null };
    renderService("staff");
    expect(await screen.findByRole("heading", { name: "Tune-up" })).toBeTruthy();
    expect(screen.queryByText("Descripción para el cliente")).toBeNull();
  });
});
