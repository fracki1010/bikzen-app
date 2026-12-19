// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { App } from "./App";

function renderApp(session: React.ComponentProps<typeof App>["session"], path = "/catalog") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App session={session} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// Links are queried inside the bottom bar: the desktop sidebar repeats the same links.
function mobileNav() {
  return screen.getByRole("navigation", { name: "Navegación principal" });
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("app shell", () => {
  it("asks to sign in when there is no session", () => {
    renderApp({ status: "signed-out" });
    expect(screen.getByText(/Iniciá sesión para continuar/)).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("admin sees Puesto, bikes, stock and Más in the bottom bar", () => {
    renderApp({ status: "signed-in", role: "admin" });
    const nav = mobileNav();
    expect(nav.textContent).toMatch(/Puesto/);
    expect(nav.textContent).toMatch(/Bicicletas/);
    expect(nav.textContent).toMatch(/Stock/);
    expect(nav.textContent).toMatch(/Más/);
    expect(nav.textContent).not.toMatch(/Catálogo/);
    expect(nav.textContent).not.toMatch(/Clientes/);
  });

  it("staff sees catalog, bikes and Más, but not stock", () => {
    renderApp({ status: "signed-in", role: "staff" });
    const nav = mobileNav();
    expect(nav.textContent).toMatch(/Catálogo/);
    expect(nav.textContent).toMatch(/Bicicletas/);
    expect(nav.textContent).toMatch(/Más/);
    expect(nav.textContent).not.toMatch(/Stock/);
  });

  it("Más opens a side menu with the screens left out of the bottom bar", () => {
    renderApp({ status: "signed-in", role: "admin" });
    fireEvent.click(within(mobileNav()).getByRole("button", { name: "Más" }));
    const sheet = within(screen.getByRole("dialog", { name: "Menú Más" }));
    expect(sheet.getByRole("link", { name: "Catálogo" }).getAttribute("href")).toBe("/catalog");
    expect(sheet.getByRole("link", { name: "Clientes" }).getAttribute("href")).toBe("/customers");
    expect(sheet.getByRole("link", { name: "Caja" }).getAttribute("href")).toBe("/caja");
    expect(sheet.getByRole("link", { name: "Deudas" }).getAttribute("href")).toBe("/deudas");
    expect(sheet.queryByRole("link", { name: "Puesto" })).toBeNull();
  });

  it("switching to customers from Más shows the customer search", async () => {
    renderApp({ status: "signed-in", role: "staff" });
    fireEvent.click(within(mobileNav()).getByRole("button", { name: "Más" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Menú Más" })).getByRole("link", { name: "Clientes" }));
    expect(await screen.findByLabelText("Buscar cliente")).toBeTruthy();
  });

  it("each bottom tab is a link to its own route", () => {
    renderApp({ status: "signed-in", role: "admin" });
    const nav = within(mobileNav());
    expect(nav.getByRole("link", { name: "Puesto" }).getAttribute("href")).toBe("/puesto");
    expect(nav.getByRole("link", { name: "Bicicletas" }).getAttribute("href")).toBe("/bikes");
    expect(nav.getByRole("link", { name: "Stock" }).getAttribute("href")).toBe("/stock");
  });

  it("admin can open the debts route", async () => {
    renderApp({ status: "signed-in", role: "admin" }, "/deudas");
    expect(await screen.findByText("Deudas de clientes")).toBeTruthy();
  });

  it("desktop sidebar links to the same routes and includes the profile", () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/catalog"]}>
          <App session={{ status: "signed-in", role: "staff" }} onSignOut={async () => {}} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const sidebar = screen.getByRole("complementary", { name: "Navegación lateral" });
    expect(within(sidebar).getByRole("link", { name: "Catálogo" }).getAttribute("href")).toBe("/catalog");
    expect(within(sidebar).getByRole("link", { name: "Perfil" }).getAttribute("href")).toBe("/perfil");
    expect(within(sidebar).queryByRole("link", { name: "Stock" })).toBeNull();
  });

  it("customers: the list is always there, and the file of the open customer sits beside it", async () => {
    renderApp({ status: "signed-in", role: "admin" }, "/customers");
    expect(await screen.findByLabelText("Buscar cliente")).toBeTruthy();
    expect(screen.getByText(/Elegí un cliente de la lista/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agregar bicicleta" })).toBeNull();
    cleanup();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const body = url.endsWith("/api/customers/c1")
          ? { id: "c1", name: "Lucía Fernández", phone: "1145238910", active: true }
          : [];
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    renderApp({ status: "signed-in", role: "admin" }, "/customers/c1");
    expect(await screen.findByLabelText("Buscar cliente")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Agregar bicicleta" })).toBeTruthy();
    expect(screen.queryByText(/Elegí un cliente de la lista/)).toBeNull();
  });

  it("platform superadmin gets only the Empresas screen; shop admins never see it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
    renderApp({ status: "platform" }, "/catalog");
    expect(await screen.findByRole("heading", { name: "Empresas" })).toBeTruthy();
    expect(screen.getByText("Superadmin")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Catálogo" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Navegación principal" })).toBeNull();
    cleanup();

    renderApp({ status: "signed-in", role: "admin" }, "/catalog");
    expect(screen.queryByRole("link", { name: "Empresas" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Empresas" })).toBeNull();
  });

  it("admin can open the stock route directly", async () => {
    renderApp({ status: "signed-in", role: "admin" }, "/stock");
    expect(await screen.findByRole("heading", { name: "Stock" })).toBeTruthy();
  });

  it("staff opening the stock route is sent back to catalog", async () => {
    renderApp({ status: "signed-in", role: "staff" }, "/stock");
    expect(screen.queryByRole("heading", { name: "Stock" })).toBeNull();
    expect(await screen.findByRole("heading", { name: "Catálogo" })).toBeTruthy();
  });

  it("unknown routes fall back to catalog", async () => {
    renderApp({ status: "signed-in", role: "staff" }, "/no-existe");
    expect(await screen.findByRole("heading", { name: "Catálogo" })).toBeTruthy();
  });
  it("signed-out shows a sign-in form that calls onSignIn", async () => {
    const onSignIn = vi.fn(async () => {});
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <App session={{ status: "signed-out" }} onSignIn={onSignIn} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "dueno@taller.com" } });
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    await vi.waitFor(() => expect(onSignIn).toHaveBeenCalledWith("dueno@taller.com", "secret"));
  });
});

describe("session loading and navigation", () => {
  it("shows only the logo while the stored session is being restored", () => {
    renderApp({ status: "loading" });
    expect(screen.queryByText(/Iniciá sesión para continuar/)).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("highlights Bicicletas on bike and job screens, and Más on the screens it holds", () => {
    renderApp({ status: "signed-in", role: "admin" }, "/bikes/b1");
    expect(within(mobileNav()).getByRole("link", { name: "Bicicletas" }).className).toMatch(/bg-primary-container/);
    expect(within(mobileNav()).getByRole("button", { name: "Más" }).className).not.toMatch(/bg-primary-container/);
    cleanup();

    renderApp({ status: "signed-in", role: "admin" }, "/jobs/j1");
    expect(within(mobileNav()).getByRole("link", { name: "Bicicletas" }).className).toMatch(/bg-primary-container/);
    cleanup();

    renderApp({ status: "signed-in", role: "admin" }, "/customers");
    expect(within(mobileNav()).getByRole("button", { name: "Más" }).className).toMatch(/bg-primary-container/);
  });

  it("shows a sign-out button on the profile page that calls onSignOut", async () => {
    const onSignOut = vi.fn(async () => {});
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/perfil"]}>
          <App session={{ status: "signed-in", role: "staff" }} onSignOut={onSignOut} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("Personal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await vi.waitFor(() => expect(onSignOut).toHaveBeenCalledTimes(1));
  });
});
