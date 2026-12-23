// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DebtsScreen } from "./DebtsScreen";

const DEBTORS = [
  { id: "c-ana", name: "Ana Pérez", phone: "11 5555-0001", balanceCents: 5000 },
  { id: "c-leo", name: "Leo Gómez", phone: "11 5555-0002", balanceCents: 22500 },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function debtsFetch(post: () => Response = () => jsonResponse({ id: "p1" }, 201)) {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") return post();
    return jsonResponse(DEBTORS);
  });
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DebtsScreen />
    </QueryClientProvider>,
  );
}

// Opens the "Cobrar" drawer of one debtor and returns the drawer.
async function openCard(name: string): Promise<HTMLElement> {
  const card = (await screen.findByText(name)).closest("div.bg-surface-container-lowest");
  if (!(card instanceof HTMLElement)) throw new Error(`no row for ${name}`);
  fireEvent.click(within(card).getByRole("button", { name: "Cobrar" }));
  return screen.findByRole("dialog");
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DebtsScreen", () => {
  it("lists every debtor with the amount they owe", async () => {
    vi.stubGlobal("fetch", debtsFetch());
    renderScreen();
    expect(await screen.findByText("Ana Pérez")).toBeTruthy();
    expect(screen.getByText("Leo Gómez")).toBeTruthy();
    expect(screen.getByText("Deudas de clientes")).toBeTruthy();
  });

  it("posts a debt payment in cents with the chosen method", async () => {
    const fetchMock = debtsFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();

    const row = await openCard("Ana Pérez");
    fireEvent.change(within(row).getByLabelText("Monto"), { target: { value: "12,50" } });
    fireEvent.change(within(row).getByLabelText("Forma de pago"), { target: { value: "transfer" } });
    fireEvent.click(within(row).getByRole("button", { name: "Registrar pago" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Pago registrado"));
    const post = fetchMock.mock.calls.find(([url]) => url === "/api/customers/c-ana/payments");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ amountCents: 1250, method: "transfer", origin: "debts" });
  });

  it("explains inside the drawer that the customer owes less than the amount", async () => {
    vi.stubGlobal("fetch", debtsFetch(() => jsonResponse({ code: "DEBT_ALREADY_PAID", message: "English message" }, 409)));
    renderScreen();
    const row = await openCard("Ana Pérez");
    fireEvent.change(within(row).getByLabelText("Monto"), { target: { value: "999" } });
    fireEvent.click(within(row).getByRole("button", { name: "Registrar pago" }));
    expect((await within(row).findByRole("alert")).textContent).toBe("El cliente debe menos que ese monto. Revisá su saldo.");
  });

  it("does not show one customer's error in another customer's drawer", async () => {
    let paidElsewhere = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method !== "POST") return jsonResponse(paidElsewhere ? DEBTORS.slice(1) : DEBTORS);
        paidElsewhere = true;
        return jsonResponse({ code: "DEBT_ALREADY_PAID" }, 409);
      }),
    );
    renderScreen();
    const row = await openCard("Ana Pérez");
    fireEvent.change(within(row).getByLabelText("Monto"), { target: { value: "50" } });
    fireEvent.click(within(row).getByRole("button", { name: "Registrar pago" }));
    await waitFor(() => expect(screen.queryByText("Ana Pérez")).toBeNull());
    expect(screen.getByRole("alert").textContent).toContain("debe menos");
    await openCard("Leo Gómez");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("posts a split debt payment as one part per method", async () => {
    const fetchMock = debtsFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderScreen();

    const row = await openCard("Ana Pérez");
    fireEvent.click(within(row).getByRole("button", { name: "Dividir pago" }));
    fireEvent.change(within(row).getByLabelText("Monto de la parte 1"), { target: { value: "30" } });
    fireEvent.click(within(row).getByRole("button", { name: "Agregar parte" }));
    fireEvent.change(within(row).getByLabelText("Forma de pago de la parte 2"), { target: { value: "transfer" } });
    fireEvent.change(within(row).getByLabelText("Monto de la parte 2"), { target: { value: "20" } });
    fireEvent.click(within(row).getByRole("button", { name: "Registrar pago" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Pago registrado"));
    const post = fetchMock.mock.calls.find(([url]) => url === "/api/customers/c-ana/payments");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      payments: [
        { method: "cash", amountCents: 3000 },
        { method: "transfer", amountCents: 2000 },
      ],
      origin: "debts",
    });
  });

  it("shows the server message when the payment is refused", async () => {
    vi.stubGlobal(
      "fetch",
      debtsFetch(() => jsonResponse({ code: "CASH_CLOSED", message: "La caja está cerrada" }, 409)),
    );
    renderScreen();

    const row = await openCard("Ana Pérez");
    fireEvent.change(within(row).getByLabelText("Monto"), { target: { value: "10" } });
    fireEvent.click(within(row).getByRole("button", { name: "Registrar pago" }));

    expect((await screen.findByRole("alert")).textContent).toBe("La caja está cerrada");
  });
});
