// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PhotoGallery } from "./PhotoGallery";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderGallery() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PhotoGallery owner={{ bikeId: "bike1" }} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PhotoGallery", () => {
  it("lists the photos of the bike", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([{ id: "p1", url: "https://res.cloudinary.com/x/a.jpg", publicId: "bikzen/t/a" }])));
    renderGallery();
    expect(await screen.findByRole("list", { name: "Galería" })).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("rejects a file that is not an image we accept, without uploading", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    renderGallery();
    await screen.findByText("Todavía no hay fotos.");

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "doc.pdf", { type: "application/pdf" })] } });

    expect((await screen.findByRole("alert")).textContent).toBe("La foto debe ser JPG, PNG o WebP.");
    expect(fetchMock.mock.calls.some(([url]) => url.includes("cloudinary"))).toBe(false);
  });

  it("rejects a photo above 10 MB", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    renderGallery();
    await screen.findByText("Todavía no hay fotos.");

    const big = new File(["x"], "big.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 11 * 1024 * 1024 });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [big] } });

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("La foto supera los 10 MB."));
  });
});
