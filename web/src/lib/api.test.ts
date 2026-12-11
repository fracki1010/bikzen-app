import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, apiFetch, apiJson, setTokenProvider } from "./api";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => json([]));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  setTokenProvider(async () => null);
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("sends the bearer token of the signed-in user (AC: authenticated requests)", async () => {
    setTokenProvider(async () => "token-123");

    await apiFetch("/api/services");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer token-123");
  });

  it("sends no authorization header when nobody is signed in", async () => {
    setTokenProvider(async () => null);

    await apiFetch("/api/services");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).has("authorization")).toBe(false);
  });

  it("returns the raw response without throwing, so forms can check ok", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "VALIDATION", message: "bad" }, 400));

    const response = await apiFetch("/api/services", { method: "POST", body: "{}" });
    expect(response.ok).toBe(false);
  });

  it("apiJson turns the public error envelope into a typed error", async () => {
    fetchMock.mockResolvedValueOnce(json({ code: "INSUFFICIENT_STOCK", message: "Not enough stock" }, 409));

    await expect(apiJson("/api/bikes/b1/jobs", { method: "POST", body: "{}" })).rejects.toMatchObject({
      status: 409,
      code: "INSUFFICIENT_STOCK",
      message: "Not enough stock",
    });
    fetchMock.mockResolvedValueOnce(json({ code: "FORBIDDEN", message: "Admin role required" }, 403));
    await expect(apiJson("/api/x")).rejects.toBeInstanceOf(ApiRequestError);
  });
});
