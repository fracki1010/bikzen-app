// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { CatalogScreen } from "./CatalogScreen";

const services = [{ id: "s1", name: "Tune-up", active: true, salePriceCents: 5600 }];
const costing = { id: "s1", costCents: 4000, profitCents: 1600 };

function renderScreen(role: "admin" | "staff") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CatalogScreen role={role} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    const body = String(url).endsWith("/costing") ? costing : services;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("catalog screen", () => {
  it("staff sees only name and price, and never requests costing (AC7, AC8)", async () => {
    renderScreen("staff");

    expect(await screen.findByText("Tune-up")).toBeTruthy();
    expect(screen.getByText("$ 56,00")).toBeTruthy();
    expect(screen.queryByText(/costo/i)).toBeNull();
    expect(screen.queryByText(/ganancia/i)).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/costing"))).toBe(false);
  });

  it("the whole service card is the link to its detail, not just the name", async () => {
    renderScreen("staff");

    const card = await screen.findByRole("link", { name: /Tune-up/ });
    expect(card.getAttribute("href")).toBe("/services/s1");
    expect(card.textContent).toContain("$ 56,00");
  });

  it("admin sees cost and profit next to the price (AC1, AC2)", async () => {
    renderScreen("admin");

    expect(await screen.findByText("Tune-up")).toBeTruthy();
    expect(await screen.findByText("$ 40,00")).toBeTruthy();
    expect(screen.getByText("$ 16,00")).toBeTruthy();
  });
});
