// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";

function renderApp(session: React.ComponentProps<typeof App>["session"]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <App session={session} />
    </QueryClientProvider>,
  );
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
    expect(screen.getByText(/sign in/i)).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("admin sees catalog, customers and stock", () => {
    renderApp({ status: "signed-in", role: "admin" });
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toMatch(/Catalog/);
    expect(nav.textContent).toMatch(/Customers/);
    expect(nav.textContent).toMatch(/Stock/);
  });

  it("staff sees catalog and customers, but not stock", () => {
    renderApp({ status: "signed-in", role: "staff" });
    const nav = screen.getByRole("navigation");
    expect(nav.textContent).toMatch(/Catalog/);
    expect(nav.textContent).toMatch(/Customers/);
    expect(nav.textContent).not.toMatch(/Stock/);
  });

  it("switching to customers shows the customer search", () => {
    renderApp({ status: "signed-in", role: "staff" });
    fireEvent.click(screen.getByRole("button", { name: "Customers" }));
    expect(screen.getByLabelText("Search customer")).toBeTruthy();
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
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await vi.waitFor(() => expect(onSignIn).toHaveBeenCalledWith("dueno@taller.com", "secret"));
  });
});
