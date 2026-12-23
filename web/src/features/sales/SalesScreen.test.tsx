// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { SalesScreen } from "./SalesScreen";

const line = (name: string, quantity: number, unitPriceCents: number) => ({ name, quantity, unitPriceCents, totalCents: quantity * unitPriceCents });
const sale = (id: string, over: object) => ({
  id,
  createdAt: "2026-03-05T15:00:00.000Z",
  status: "confirmed",
  isJob: false,
  lines: [],
  ...over,
});

const SALES = [
  sale("split", {
    createdAt: "2026-03-11T01:30:00.000Z",
    totalCents: 100000,
    payments: [{ method: "cash", amountCents: 60000 }, { method: "transfer", amountCents: 40000 }],
    lines: [line("Cámara 29", 2, 50000)],
  }),
  sale("cancelled", { status: "cancelled", totalCents: 700000, payments: [{ method: "cash", amountCents: 700000 }], lines: [line("Casco", 1, 700000)] }),
  sale("account", { totalCents: 20000, payments: [{ method: "account", amountCents: 20000 }], lines: [line("Parche", 1, 20000)] }),
  sale("job", { isJob: true, totalCents: 5000, payments: [{ method: "cash", amountCents: 5000 }], lines: [line("Service", 1, 9000)] }),
];

let urls: string[];
let sales: unknown[];

beforeEach(() => {
  urls = [];
  sales = SALES;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-20T15:00:00.000Z") });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ sales }), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SalesScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const list = () => screen.findByRole("list", { name: "Ventas" });
const chip = (name: string) => within(screen.getByRole("group", { name: "Medio de pago" })).getByRole("button", { name });
const totalSold = () => screen.getByText("Total vendido").nextElementSibling?.textContent?.replace(/\s/g, "");

describe("Ventas", () => {
  it("opens on this month and lists date, method and total, with the Argentine day", async () => {
    renderScreen();
    const rows = within(await list()).getAllByRole("button");
    expect(urls[0]).toContain("/api/sales?from=2026-03-01&to=2026-03-20");
    expect((screen.getByLabelText("Período") as HTMLSelectElement).value).toBe("Este mes");
    expect(rows).toHaveLength(4);
    // 01:30Z of the 11th is 22:30 of the 10th in Argentina.
    expect(rows[0]!.textContent).toContain("10/03/2026");
    expect(rows[0]!.textContent).toContain("10:30");
    expect(rows[0]!.textContent).toContain("Efectivo + Transferencia");
    expect(rows[0]!.textContent?.replace(/\s/g, "")).toContain("$1.000,00");
  });

  it("goes to today with one tap", async () => {
    renderScreen();
    await list();
    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    await list();
    expect(urls.at(-1)).toContain("from=2026-03-20&to=2026-03-20");
    expect((screen.getByLabelText("Período") as HTMLSelectElement).value).toBe("Hoy");
    expect(screen.getByRole("button", { name: "Hoy" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "Ayer" } });
    await list();
    for (const name of ["Hoy", "Este mes"]) expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("false");
  });

  it("stops calling the range Hoy once the day is over", async () => {
    renderScreen();
    await list();
    const period = screen.getByLabelText("Período") as HTMLSelectElement;
    fireEvent.change(period, { target: { value: "Hoy" } });
    await list();
    expect(period.value).toBe("Hoy");
    vi.setSystemTime(new Date("2026-03-21T15:00:00.000Z"));
    fireEvent.click(chip("Efectivo"));
    expect(period.value).toBe("Personalizado");
    expect((screen.getByLabelText("Desde") as HTMLInputElement).value).toBe("2026-03-20");
  });

  it("adds account sales, leaves cancelled ones out of the total and marks them", async () => {
    renderScreen();
    const rows = within(await list()).getAllByRole("button");
    expect(totalSold()).toBe("$1.250,00");
    expect(screen.getByText("3 ventas · 1 anulada, no suma")).toBeTruthy();
    expect(within(rows[1]!).getByText("Anulada")).toBeTruthy();
  });

  it("filters by method: a split sale counts only the part paid that way", async () => {
    renderScreen();
    await list();
    fireEvent.click(chip("Transferencia"));
    expect(totalSold()).toBe("$400,00");
    const [row, ...rest] = within(await list()).getAllByRole("button");
    expect(rest).toHaveLength(0);
    expect(row!.textContent?.replace(/\s/g, "")).toContain("de$1.000,00");

    fireEvent.click(chip("Efectivo"));
    expect(totalSold()).toBe("$650,00");
    fireEvent.click(chip("Mercado Pago"));
    expect(screen.getByText("No hay ventas con ese medio de pago en este período.")).toBeTruthy();
  });

  it("never adds a cancelled split sale, under any method", async () => {
    sales = [{ ...SALES[0], status: "cancelled" }];
    renderScreen();
    await list();
    for (const name of ["Todos", "Efectivo", "Transferencia"]) {
      fireEvent.click(chip(name));
      expect(within(await list()).getAllByRole("button")).toHaveLength(1);
      expect(totalSold()).toBe("$0,00");
    }
  });

  it("shows products, quantities and prices of a sale", async () => {
    renderScreen();
    fireEvent.click(within(await list()).getAllByRole("button")[0]!);
    const items = within(screen.getByRole("dialog")).getByRole("list", { name: "Productos y servicios" });
    const text = items.textContent?.replace(/\s/g, "");
    expect(text).toContain("Cámara29");
    expect(text).toContain("2×$500,00");
    expect(text).toContain("$1.000,00");
    expect(screen.queryByText(/cambió después de cobrarse/)).toBeNull();
  });

  it("says when a job was edited after it was charged", async () => {
    renderScreen();
    fireEvent.click(within(await list()).getAllByRole("button")[3]!);
    expect(screen.getByText(/El trabajo cambió después de cobrarse/)).toBeTruthy();
  });

  it("says when the period has no sales, and asks nothing for a period that is not valid", async () => {
    sales = [];
    renderScreen();
    expect(await screen.findByText("No hay ventas en este período.")).toBeTruthy();
    const before = urls.length;
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "Personalizado" } });
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "" } });
    expect(screen.getByRole("alert").textContent).toBe("Elige las dos fechas.");
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2025-03-01" } });
    expect(screen.getByRole("alert").textContent).toBe("Elige un período de hasta un año.");
    expect(urls).toHaveLength(before);
  });

  it("shows fifty sales and then the rest, with the total of all of them", async () => {
    sales = Array.from({ length: 60 }, (_, i) => sale(`s${i}`, { totalCents: 1000, payments: [{ method: "cash", amountCents: 1000 }] }));
    renderScreen();
    expect(within(await list()).getAllByRole("button")).toHaveLength(50);
    expect(totalSold()).toBe("$600,00");
    fireEvent.click(screen.getByRole("button", { name: "Ver más ventas" }));
    expect(within(await list()).getAllByRole("button")).toHaveLength(60);
  });
});
