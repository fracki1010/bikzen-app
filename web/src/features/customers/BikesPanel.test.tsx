// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { BikesPanel } from "./BikesPanel";

const bikes = [
  { id: "b1", brand: "Oxford", model: "Rutero", identifier: "OX-1", customerId: "c1", customerName: "Ana Pérez" },
  { id: "b2", brand: "Canyon", model: "Grail", identifier: null, customerId: "c2", customerName: "Bruno Díaz" },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BikesPanel />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => json(bikes)));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bicicletas list", () => {
  it("shows every bike, and the whole card opens its ficha", async () => {
    renderPanel();
    const card = await screen.findByRole("link", { name: /Oxford Rutero/ });
    expect(card.getAttribute("href")).toBe("/bikes/b1");
    expect(card.textContent).toContain("Ana Pérez");
    expect(card.textContent).toContain("OX-1");
  });

  it("filters by brand", async () => {
    renderPanel();
    await screen.findByRole("link", { name: /Oxford Rutero/ });
    fireEvent.click(within(screen.getByRole("group", { name: "Marca" })).getByRole("button", { name: "Canyon" }));
    expect(screen.queryByRole("link", { name: /Oxford Rutero/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Canyon Grail/ })).toBeTruthy();
  });

  it("searches by the owner's name", async () => {
    renderPanel();
    await screen.findByRole("link", { name: /Oxford Rutero/ });
    fireEvent.change(screen.getByLabelText("Buscar bicicleta"), { target: { value: "bruno" } });
    expect(screen.queryByRole("link", { name: /Oxford Rutero/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Canyon Grail/ })).toBeTruthy();
  });

  it("says when no bike matches the filters", async () => {
    renderPanel();
    await screen.findByRole("link", { name: /Oxford Rutero/ });
    fireEvent.change(screen.getByLabelText("Buscar bicicleta"), { target: { value: "zzz" } });
    expect(screen.getByText("Ninguna bicicleta coincide con los filtros")).toBeTruthy();
  });
});
