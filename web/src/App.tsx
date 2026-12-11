import { useState } from "react";
import { CatalogScreen } from "./features/catalog/CatalogScreen";
import { CustomerPanel } from "./features/customers/CustomerPanel";
import { StockPanel } from "./features/inventory/StockPanel";

export type Session = { status: "signed-out" } | { status: "signed-in"; role: "admin" | "staff" };

type Section = "catalog" | "customers" | "stock";

const LABELS: Record<Section, string> = {
  catalog: "Catalog",
  customers: "Customers",
  stock: "Stock",
};

// Stock is admin-only: staff never sees the tab, and the API rejects them anyway.
function sectionsFor(role: "admin" | "staff"): Section[] {
  return role === "admin" ? ["catalog", "customers", "stock"] : ["catalog", "customers"];
}

function SignInForm({ onSignIn }: { onSignIn: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await onSignIn(email.trim(), password);
    } catch {
      setError("Email or password is not valid.");
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        Email
        <input className="min-h-11 rounded border px-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        Password
        <input className="min-h-11 rounded border px-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="submit" className="min-h-11 rounded bg-neutral-900 px-4 text-white">
        Sign in
      </button>
    </form>
  );
}

export function App({
  session,
  onSignIn,
}: {
  session: Session;
  onSignIn?: (email: string, password: string) => Promise<void>;
}) {
  const [section, setSection] = useState<Section>("catalog");

  if (session.status === "signed-out") {
    return (
      <main className="min-h-dvh bg-white p-4 text-slate-900">
        <h1 className="text-xl font-semibold">Bikzen</h1>
        <p className="mt-2">Sign in to continue.</p>
        {onSignIn && <SignInForm onSignIn={onSignIn} />}
      </main>
    );
  }

  const sections = sectionsFor(session.role);
  const current = sections.includes(section) ? section : "catalog";

  return (
    <main className="min-h-dvh bg-white text-slate-900">
      <nav className="flex gap-2 overflow-x-auto border-b p-2" aria-label="Sections">
        {sections.map((s) => (
          <button
            key={s}
            type="button"
            className={`min-h-11 rounded px-3 ${s === current ? "bg-neutral-900 text-white" : "bg-neutral-100"}`}
            onClick={() => setSection(s)}
          >
            {LABELS[s]}
          </button>
        ))}
      </nav>

      {current === "catalog" && <CatalogScreen role={session.role} />}
      {current === "customers" && <CustomerPanel />}
      {current === "stock" && <StockPanel />}
    </main>
  );
}
