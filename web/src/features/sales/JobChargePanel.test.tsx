// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { JobChargePanel } from "./JobChargePanel";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const BIKE = { id: "b1", brand: "Oxford", model: "Rutero", customerName: "Ana Pérez" };
const JOB = { id: "j1", date: "2026-12-14", lines: [{ name: "Cambio de cámara", salePriceCents: 3000 }], totalSaleCents: 3000, chargedSaleId: null };

function renderPanel(cashOpen: boolean, fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <JobChargePanel />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("JobChargePanel", () => {
  it("finds a bike, lists its unpaid jobs and charges one with the chosen method", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST" && url === "/api/jobs/j1/charge") return json({ id: "s1" }, 201);
      if (url === "/api/bikes") return json([BIKE]);
      if (url === "/api/bikes/b1/jobs") return json([JOB]);
      if (url === "/api/cash/current") return json({ session: { id: "c" } });
      return json(null);
    });
    renderPanel(true, fetchMock);

    fireEvent.change(screen.getByLabelText("Buscar bicicleta"), { target: { value: "oxford" } });
    fireEvent.click(await screen.findByRole("button", { name: /Oxford Rutero/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Transferencia" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cobrar $ 30,00" }));

    expect(await screen.findByRole("status")).toBeTruthy();
    const post = fetchMock.mock.calls.find(([url, init]) => url === "/api/jobs/j1/charge" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ paymentMethod: "transfer" });
  });

  it("disables charging while the cash drawer is closed", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/bikes") return json([BIKE]);
      if (url === "/api/bikes/b1/jobs") return json([JOB]);
      if (url === "/api/cash/current") return json(null);
      return json(null);
    });
    renderPanel(false, fetchMock);

    fireEvent.change(screen.getByLabelText("Buscar bicicleta"), { target: { value: "oxford" } });
    fireEvent.click(await screen.findByRole("button", { name: /Oxford Rutero/ }));
    const charge = await screen.findByRole("button", { name: "Cobrar $ 30,00" });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("La caja está cerrada"));
    expect((charge as HTMLButtonElement).disabled).toBe(true);
  });
});
