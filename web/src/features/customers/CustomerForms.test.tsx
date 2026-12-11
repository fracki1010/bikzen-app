// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { EditCustomerPage, NewCustomerPage } from "./CustomerForms";

const customer = { id: "c1", name: "Ana Pérez", phone: "3511234567", active: true };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderAt(path: string, routes: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function requestsTo(fetchMock: ReturnType<typeof vi.fn>, method: string, url: string) {
  return fetchMock.mock.calls.filter(([u, init]) => u === url && (init?.method ?? "GET") === method);
}

function bodyOf(fetchMock: ReturnType<typeof vi.fn>, method: string, url: string) {
  const call = fetchMock.mock.calls.find(([u, init]) => u === url && init?.method === method);
  if (!call) throw new Error(`No ${method} ${url}`);
  return JSON.parse(call[1].body);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url === "/api/customers") return json({ id: "c9" }, 201);
    if (init?.method === "PATCH" && url === "/api/customers/c1") return json({ ok: true });
    if (url === "/api/customers/c1") return json(customer);
    return json({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("new customer", () => {
  const routes = (
    <>
      <Route path="/customers/new" element={<NewCustomerPage />} />
      <Route path="/customers/:customerId" element={<p>PROFILE</p>} />
    </>
  );

  it("creates the customer and opens its profile", async () => {
    renderAt("/customers/new", routes);
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Luis Gómez" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "3519998877" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cliente" }));

    expect(await screen.findByText("PROFILE")).toBeTruthy();
    expect(bodyOf(fetchMock, "POST", "/api/customers")).toEqual({ name: "Luis Gómez", phone: "3519998877" });
  });

  it("marks a blank name as required without sending a request", async () => {
    renderAt("/customers/new", routes);
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "3519998877" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cliente" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/obligatorio/i);
    expect(screen.getByLabelText("Nombre").getAttribute("aria-invalid")).toBe("true");
    expect(requestsTo(fetchMock, "POST", "/api/customers")).toHaveLength(0);
  });

  it("keeps what was typed and shows the server message when saving fails", async () => {
    fetchMock.mockImplementationOnce(async () => json({ code: "VALIDATION", message: "phone is invalid" }, 400));
    renderAt("/customers/new", routes);
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Luis Gómez" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cliente" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/phone is invalid/));
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Luis Gómez");
  });

  it("points the phone field at the existing customer when the phone is already in use", async () => {
    fetchMock.mockImplementationOnce(async () => json({ code: "DUPLICATE", message: "An active customer already has this phone" }, 409));
    renderAt("/customers/new", routes);
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Leo Messi" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "3511234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cliente" }));

    expect(await screen.findByText("Ya existe un cliente activo con este teléfono.")).toBeTruthy();
    expect(screen.getByLabelText("Teléfono").getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByText("PROFILE")).toBeNull();
  });
});

describe("edit customer", () => {
  const routes = (
    <>
      <Route path="/customers/:customerId/edit" element={<EditCustomerPage />} />
      <Route path="/customers/:customerId" element={<p>PROFILE</p>} />
    </>
  );

  it("starts with the current values", async () => {
    renderAt("/customers/c1/edit", routes);
    expect(await screen.findByDisplayValue("Ana Pérez")).toBeTruthy();
    expect((screen.getByLabelText("Teléfono") as HTMLInputElement).value).toBe("3511234567");
  });

  it("sends the change and deactivates the customer when the active box is cleared", async () => {
    renderAt("/customers/c1/edit", routes);
    await screen.findByDisplayValue("Ana Pérez");
    fireEvent.click(screen.getByLabelText("Activo"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar cliente" }));

    expect(await screen.findByText("PROFILE")).toBeTruthy();
    expect(bodyOf(fetchMock, "PATCH", "/api/customers/c1")).toEqual({ name: "Ana Pérez", phone: "3511234567", active: false });
  });
});
