// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BikeSharePanel, whatsappUrl } from "./BikeSharePanel";

const TOKEN = "abcDEF123_-abcDEF123_-abcDEF12";
let fetchMock: ReturnType<typeof vi.fn>;
let state: { enabled: boolean; token: string | null };

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BikeSharePanel bikeId="b1" bikeName="Oxford Rutero" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state = { enabled: true, token: TOKEN };
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/bikes/b1/share" && init?.method === "PATCH") {
      state = { ...state, enabled: JSON.parse(String(init.body)).enabled };
      return json({ enabled: state.enabled });
    }
    if (url === "/api/bikes/b1/share/regenerate") {
      state = { enabled: true, token: "NEWTOKEN_0000000000000000000000" };
      return json({ token: state.token });
    }
    return json(state);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("owner share panel", () => {
  it("shows the read-only link with copy and WhatsApp actions", async () => {
    renderPanel();
    expect(await screen.findByText(/\/share\/abcDEF123/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeTruthy();
    const wa = screen.getByRole("link", { name: "Enviar por WhatsApp" });
    expect(wa.getAttribute("href")).toContain("https://wa.me/?text=");
    expect(wa.getAttribute("href")).toContain(encodeURIComponent(TOKEN));
  });

  it("builds the WhatsApp message with the bike name and the link", () => {
    const url = whatsappUrl("https://bikzen.web.app/share/x", "Oxford Rutero");
    expect(decodeURIComponent(url)).toBe("https://wa.me/?text=Ficha de tu bicicleta Oxford Rutero: https://bikzen.web.app/share/x");
  });

  it("disables the link without removing it", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Desactivar link" }));
    await waitFor(() => expect(screen.getByText("Desactivado")).toBeTruthy());
    const [, init] = fetchMock.mock.calls.find(([u, i]) => u === "/api/bikes/b1/share" && i?.method === "PATCH") as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ enabled: false });
  });

  it("regenerates only after the owner confirms", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Regenerar link" }));
    expect(fetchMock.mock.calls.some(([u]) => u === "/api/bikes/b1/share/regenerate")).toBe(false);

    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Regenerar link" }));
    expect(await screen.findByText(/Link nuevo creado/)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([u]) => u === "/api/bikes/b1/share/regenerate")).toBe(true);
  });
});
