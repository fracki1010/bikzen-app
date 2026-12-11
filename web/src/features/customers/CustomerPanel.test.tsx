// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CustomerPanel } from "./CustomerPanel";
import { JobForm } from "./JobForm";

const customers = [{ id: "c1", name: "Ana Pérez", phone: "3511234567", active: true }];
const bikes = [{ id: "b1", brand: "Oxford", model: "Rutero", identifier: "blue" }];
const services = [{ id: "s1", name: "Tune-up", active: true, salePriceCents: 5600 }];
const jobs = [
  { id: "j1", date: "2026-12-01", notes: null, lines: [{ name: "Tune-up", salePriceCents: 5600 }], totalSaleCents: 5600 },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url);
    if (init?.method === "POST") return json({ id: "new-job" }, 201);
    if (path.startsWith("/api/customers?q=")) return json(customers);
    if (path.endsWith("/bikes")) return json(bikes);
    if (path.endsWith("/jobs")) return json(jobs);
    if (path.startsWith("/api/services")) return json(services);
    return json([], 200);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("customer search and bike list", () => {
  it("finds a customer by name and shows their bikes (AC: search by name, bikes list)", async () => {
    renderWithClient(<CustomerPanel />);

    fireEvent.change(screen.getByLabelText("Search customer"), { target: { value: "Ana" } });
    fireEvent.click(await screen.findByRole("button", { name: /Ana Pérez/ }));

    expect(await screen.findByText("Oxford Rutero")).toBeTruthy();
  });

  it("shows the job history of the selected bike (AC: history per bike)", async () => {
    renderWithClient(<CustomerPanel />);

    fireEvent.change(screen.getByLabelText("Search customer"), { target: { value: "Ana" } });
    fireEvent.click(await screen.findByRole("button", { name: /Ana Pérez/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Oxford Rutero" }));

    const history = await screen.findByRole("list", { name: "Job history" });
    expect(await within(history).findByText("2026-12-01")).toBeTruthy();
    expect(within(history).getByText("Tune-up")).toBeTruthy();
  });

  it("offers the job form for the selected bike (AC: job registration from the panel)", async () => {
    renderWithClient(<CustomerPanel />);

    fireEvent.change(screen.getByLabelText("Search customer"), { target: { value: "Ana" } });
    fireEvent.click(await screen.findByRole("button", { name: /Ana Pérez/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Oxford Rutero" }));

    expect(await screen.findByRole("button", { name: "Save job" })).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/bikes/b1/jobs")).toBe(true);
  });
});

describe("job form", () => {
  it("registers a job for a bike with the chosen service and date (AC: job registration)", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    fireEvent.click(await screen.findByLabelText("Tune-up"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
    const [url, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "POST") as [string, RequestInit];
    expect(url).toBe("/api/bikes/b1/jobs");
    expect(JSON.parse(String(init.body))).toMatchObject({ serviceIds: ["s1"], date: "2026-12-10" });
  });

  it("requires at least one service before sending (AC: job without services is rejected)", async () => {
    renderWithClient(<JobForm bikeId="b1" />);

    await screen.findByLabelText("Tune-up");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save job" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
});
