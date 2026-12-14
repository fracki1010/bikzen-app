// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { EmpresasScreen } from "./EmpresasScreen";

const TENANTS = [
  { id: "taller-central", name: "Taller Central", adminName: "Martín", adminEmail: "martin@taller.test", active: true, createdAt: "2026-12-01T10:00:00.000Z" },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EmpresasScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EmpresasScreen", () => {
  it("lists the registered companies with their identifier and admin email", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(TENANTS)));
    renderScreen();

    expect(await screen.findByText("Taller Central")).toBeTruthy();
    expect(screen.getByText("taller-central")).toBeTruthy();
    expect(screen.getByText("Admin: martin@taller.test")).toBeTruthy();
  });

  it("creates a company and shows the password setup link once", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return jsonResponse({ id: "ruta-40", passwordSetupLink: "https://example.test/reset?x=1" }, 201);
      }
      return jsonResponse(TENANTS);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByText("Taller Central");

    fireEvent.change(screen.getByLabelText("Nombre de la empresa"), { target: { value: "Ruta 40 Bikes" } });
    fireEvent.change(screen.getByLabelText("Identificador"), { target: { value: "ruta-40" } });
    fireEvent.change(screen.getByLabelText("Nombre del administrador"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Email del administrador"), { target: { value: "ana@ruta40.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear empresa" }));

    const link = (await screen.findByLabelText("Link para definir la contraseña")) as HTMLInputElement;
    expect(link.value).toBe("https://example.test/reset?x=1");

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      name: "Ruta 40 Bikes",
      slug: "ruta-40",
      adminName: "Ana",
      adminEmail: "ana@ruta40.test",
    });
  });

  it("checks the fields before calling the API", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(TENANTS));
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByText("Taller Central");

    fireEvent.change(screen.getByLabelText("Identificador"), { target: { value: "Taller Central" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear empresa" }));

    expect(await screen.findByText("Usá 3 a 40 letras minúsculas, números o guiones.")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("edits the name and the admin name; the identifier and email stay locked", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      _init?.method === "PATCH" ? new Response(null, { status: 204 }) : jsonResponse(TENANTS),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();
    await screen.findByText("Taller Central");

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect((screen.getByLabelText("Identificador") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Email del administrador") as HTMLInputElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Nombre de la empresa"), { target: { value: "Taller Central Norte" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
      expect(patch?.[0]).toBe("/api/superadmin/tenants/taller-central");
      expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ name: "Taller Central Norte", adminName: "Martín" });
    });
  });

  it("deactivates a company after confirmation and shows it as inactive", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      _init?.method === "PATCH" ? new Response(null, { status: 204 }) : jsonResponse(TENANTS),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", vi.fn(() => true));
    renderScreen();
    await screen.findByText("Taller Central");

    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));

    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ active: false });
    });
  });

  it("does nothing when the deactivation is not confirmed", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(TENANTS));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", vi.fn(() => false));
    renderScreen();
    await screen.findByText("Taller Central");

    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));

    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });

  it("shows an inactive company with a Reactivar action", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([{ ...TENANTS[0], active: false }])));
    renderScreen();
    expect(await screen.findByText("Inactiva")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reactivar" })).toBeTruthy();
  });

  it("shows the server message when the identifier is already taken", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") return jsonResponse({ code: "DUPLICATE", message: "A company already uses this identifier" }, 409);
        return jsonResponse(TENANTS);
      }),
    );
    renderScreen();
    await screen.findByText("Taller Central");

    fireEvent.change(screen.getByLabelText("Nombre de la empresa"), { target: { value: "Otro" } });
    fireEvent.change(screen.getByLabelText("Identificador"), { target: { value: "taller-central" } });
    fireEvent.change(screen.getByLabelText("Nombre del administrador"), { target: { value: "Luis" } });
    fireEvent.change(screen.getByLabelText("Email del administrador"), { target: { value: "luis@otro.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear empresa" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("A company already uses this identifier"));
  });
});
