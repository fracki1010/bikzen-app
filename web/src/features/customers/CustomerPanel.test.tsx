// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { CustomerPanel } from "./CustomerPanel";
import { JobForm } from "./JobForm";

const customers = [
  { id: "c1", name: "Ana Pérez", phone: "3511234567", active: true },
  { id: "c2", name: "Cliente Prueba", phone: "2615550000", active: true },
];
const services = [{ id: "s1", name: "Tune-up", active: true, salePriceCents: 5600 }];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url);
    if (init?.method === "POST") return json({ id: "new-job" }, 201);
    if (path === "/api/customers") return json(customers);
    if (path.startsWith("/api/services")) return json(services);
    return json([], 200);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("customer list", () => {
  it("shows every customer without searching, with phones formatted", async () => {
    renderWithClient(<CustomerPanel />);

    expect(await screen.findByRole("link", { name: /Ana Pérez/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Cliente Prueba/ })).toBeTruthy();
    expect(screen.getByText("351 123-4567")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Ana Pérez/ }).getAttribute("href")).toBe("/customers/c1");
  });

  it("filters the loaded list by a word from the name", async () => {
    renderWithClient(<CustomerPanel />);

    await screen.findByRole("link", { name: /Ana Pérez/ });
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "prueba" } });
    expect(screen.queryByRole("link", { name: /Ana Pérez/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Cliente Prueba/ })).toBeTruthy();
  });

  it("filters by phone digits, ignoring separators", async () => {
    renderWithClient(<CustomerPanel />);

    await screen.findByRole("link", { name: /Ana Pérez/ });
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "351-123" } });
    expect(screen.getByRole("link", { name: /Ana Pérez/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Cliente Prueba/ })).toBeNull();
  });

  it("says when no customer matches the filter", async () => {
    renderWithClient(<CustomerPanel />);

    await screen.findByRole("link", { name: /Ana Pérez/ });
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "zz" } });
    expect(await screen.findByText("No se encontraron clientes")).toBeTruthy();
  });

  it("says when there are no customers at all, only after a successful load", async () => {
    fetchMock.mockImplementation(async () => json([]));
    renderWithClient(<CustomerPanel />);

    expect(await screen.findByText("Todavía no hay clientes cargados")).toBeTruthy();
  });
});

describe("job form", () => {
  it("registers a job for a bike with the chosen service and date", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    fireEvent.click(await screen.findByRole("button", { name: /Tune-up/ }));
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar trabajo" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
    const [url, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "POST") as [string, RequestInit];
    expect(url).toBe("/api/bikes/b1/jobs");
    expect(JSON.parse(String(init.body))).toMatchObject({ serviceIds: ["s1"], date: "2026-12-10" });
  });

  it("clears the service, date and notes after saving so the job is not entered twice", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    fireEvent.click(await screen.findByRole("button", { name: /Tune-up/ }));
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-10" } });
    fireEvent.change(screen.getByLabelText("Notas internas"), { target: { value: "cambio de cadena" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar trabajo" }));

    await screen.findByRole("status");
    expect((screen.getByLabelText("Fecha") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Notas internas") as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByRole("button", { name: /Tune-up/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("prefills the client detail from the chosen service until the user types their own", async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return json({ id: "new-job" }, 201);
      if (String(url).startsWith("/api/services")) {
        return json([{ id: "s1", name: "Tune-up", description: "Engrase de cadena", active: true, salePriceCents: 5600 }]);
      }
      return json([]);
    });
    renderWithClient(<JobForm bikeId="b1" />);

    fireEvent.click(await screen.findByRole("button", { name: /Tune-up/ }));
    expect((screen.getByLabelText("Detalle para el cliente") as HTMLTextAreaElement).value).toBe("Engrase de cadena");

    fireEvent.change(screen.getByLabelText("Detalle para el cliente"), { target: { value: "Solo piñones" } });
    fireEvent.click(screen.getByRole("button", { name: /Tune-up/ }));
    fireEvent.click(screen.getByRole("button", { name: /Tune-up/ }));
    expect((screen.getByLabelText("Detalle para el cliente") as HTMLTextAreaElement).value).toBe("Solo piñones");
  });

  it("filters the service cards with the search box", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).startsWith("/api/services")) {
        return json([
          { id: "s1", name: "Tune-up", description: null, active: true, salePriceCents: 5600 },
          { id: "s2", name: "Cambio de cámara", description: null, active: true, salePriceCents: 1500 },
        ]);
      }
      return json([]);
    });
    renderWithClient(<JobForm bikeId="b1" />);

    await screen.findByRole("button", { name: /Tune-up/ });
    fireEvent.change(screen.getByLabelText("Buscar servicio"), { target: { value: "cámara" } });
    expect(screen.queryByRole("button", { name: /Tune-up/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Cambio de cámara/ })).toBeTruthy();
  });

  it("shows the quick line and discount forms only after their buttons are pressed", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    await screen.findByRole("button", { name: /Tune-up/ });
    expect(screen.queryByLabelText("Nombre del servicio rápido")).toBeNull();
    expect(screen.queryByLabelText("Monto del ajuste")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Agregar servicio rápido" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar descuento o recargo" }));
    expect(screen.getByLabelText("Nombre del servicio rápido")).toBeTruthy();
    expect(screen.getByLabelText("Monto del ajuste")).toBeTruthy();
  });

  it("requires at least one service before sending", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    await screen.findByRole("button", { name: /Tune-up/ });
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar trabajo" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
});
