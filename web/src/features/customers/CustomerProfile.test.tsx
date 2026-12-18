// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { CustomerProfile } from "./CustomerProfile";

const customer = { id: "c1", name: "Ana Pérez", phone: "3511234567", active: true };
const bikes = [
  { id: "b1", brand: "Oxford", model: "Rutero", identifier: "blue" },
  { id: "b2", brand: "Venzo", model: "Urban", identifier: null },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function renderProfile(role?: "admin" | "staff") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/customers/c1"]}>
        <Routes>
          <Route path="/customers/:customerId" element={<CustomerProfile role={role} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/customers/c1") return json(customer);
      if (url === "/api/customers/c1/bikes") return json(bikes);
      if (url === "/api/customers/c1/balance") return json({ balanceCents: 250000, recentSales: [], recentPayments: [] });
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("customer profile", () => {
  it("shows the customer name and phone (AC-D1)", async () => {
    renderProfile();
    expect(await screen.findByRole("heading", { name: "Ana Pérez" })).toBeTruthy();
    expect(screen.getByText("351 123-4567")).toBeTruthy();
  });

  it("lists each bike as a link to its detail", async () => {
    renderProfile();
    const link = await screen.findByRole("link", { name: /Oxford Rutero/ });
    expect(link.getAttribute("href")).toBe("/bikes/b1");
    expect(screen.getByRole("link", { name: /Venzo Urban/ }).getAttribute("href")).toBe("/bikes/b2");
  });

  it("shows the pending debt to admins and links to Deudas when it is positive", async () => {
    renderProfile("admin");
    expect(await screen.findByText("Deuda pendiente")).toBeTruthy();
    expect(screen.getByText("$ 2.500,00")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cobrar en Deudas" }).getAttribute("href")).toBe("/deudas");
  });

  it("does not request the balance for staff", async () => {
    renderProfile("staff");
    await screen.findByRole("heading", { name: "Ana Pérez" });
    const calls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(calls.some((url) => url.includes("/balance"))).toBe(false);
    expect(screen.queryByText("Deuda pendiente")).toBeNull();
  });
});
