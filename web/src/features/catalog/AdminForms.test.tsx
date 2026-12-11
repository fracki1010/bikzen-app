// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ServiceForm } from "./ServiceForm";
import { SupplyForm } from "./SupplyForm";

const supplies = [{ id: "p1", name: "Chain", unit: "unit" as const, unitCostCents: 1500 }];

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "new-id" }), {
    status: 201,
    headers: { "content-type": "application/json" },
  }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function postedBody(): unknown {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return JSON.parse(String(init.body));
}

describe("admin service form", () => {
  it("previews the sale price from labor, recipe and margin (AC1, AC2)", async () => {
    renderWithClient(<ServiceForm supplies={supplies} />);

    fireEvent.change(screen.getByLabelText("Labor"), { target: { value: "25.00" } });
    fireEvent.change(screen.getByLabelText("Supply"), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Margin %"), { target: { value: "40" } });

    expect(await screen.findByText("Sale price 56.00")).toBeTruthy();
    expect(screen.getByText("Profit 16.00")).toBeTruthy();
  });

  it("posts a valid service with its recipe and margin (AC5)", async () => {
    renderWithClient(<ServiceForm supplies={supplies} />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Tune-up" } });
    fireEvent.change(screen.getByLabelText("Labor"), { target: { value: "25.00" } });
    fireEvent.change(screen.getByLabelText("Supply"), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Margin %"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Save service" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/services");
    expect(init.method).toBe("POST");
    expect(postedBody()).toMatchObject({
      name: "Tune-up",
      laborCents: 2500,
      marginPercent: 40,
      recipe: [{ supplyId: "p1", quantity: 1 }],
    });
  });

  it("blocks a zero quantity before sending anything (AC5)", async () => {
    renderWithClient(<ServiceForm supplies={supplies} />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Tune-up" } });
    fireEvent.change(screen.getByLabelText("Labor"), { target: { value: "25.00" } });
    fireEvent.change(screen.getByLabelText("Supply"), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save service" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("admin supply form", () => {
  it("creates a supply in centimetres with cost converted to cents (AC9)", async () => {
    renderWithClient(<SupplyForm />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cable" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "cm" } });
    fireEvent.change(screen.getByLabelText("Unit cost"), { target: { value: "0.20" } });
    fireEvent.change(screen.getByLabelText("Stock"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save supply" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(postedBody()).toMatchObject({ name: "Cable", unit: "cm", unitCostCents: 20, stockQuantity: 500 });
  });

  it("rejects a negative unit cost before sending anything (AC9)", async () => {
    renderWithClient(<SupplyForm />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cable" } });
    fireEvent.change(screen.getByLabelText("Unit cost"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save supply" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
