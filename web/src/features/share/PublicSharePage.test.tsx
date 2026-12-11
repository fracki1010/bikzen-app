// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PublicSharePage } from "./PublicSharePage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PublicSharePage token="tok" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("public share page", () => {
  it("shows the bike, its services with dates and amounts, and the total", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            brand: "Oxford",
            model: "Rutero",
            identifier: "OX-1",
            jobs: [{ date: "2026-12-10", services: ["Service completo", "Cambio de cubierta"], amountCents: 275000 }],
            totalSpentCents: 275000,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    renderPage();
    expect(await screen.findByRole("heading", { name: "Oxford Rutero" })).toBeTruthy();
    expect(screen.getByText("10/12/2026")).toBeTruthy();
    expect(screen.getByText("Service completo · Cambio de cubierta")).toBeTruthy();
    // The job amount and the total are both $ 2.750,00 in this fixture.
    expect(screen.getAllByText("$ 2.750,00")).toHaveLength(2);
    expect(screen.getByText("Ficha de solo lectura")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("says the link is not available when the token is unknown or disabled", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    renderPage();
    expect((await screen.findByRole("alert")).textContent).toContain("Este link no está disponible.");
  });
});
