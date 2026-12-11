import { useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router";
import { CatalogScreen } from "./features/catalog/CatalogScreen";
import { ServiceDetail } from "./features/catalog/ServiceDetail";
import { CustomerPanel } from "./features/customers/CustomerPanel";
import { CustomerProfile } from "./features/customers/CustomerProfile";
import { BikeDetail } from "./features/customers/BikeDetail";
import { JobDetail } from "./features/customers/JobDetail";
import { NewJobPage } from "./features/customers/NewJobPage";
import { StockPanel } from "./features/inventory/StockPanel";
import { SupplyDetail } from "./features/inventory/SupplyDetail";
import { AdjustPage, PurchasePage } from "./features/inventory/SupplyMovementForms";
import { EditCustomerPage, NewCustomerPage } from "./features/customers/CustomerForms";
import { EditBikePage, NewBikePage } from "./features/customers/BikeForms";

export type Session = { status: "signed-out" } | { status: "signed-in"; role: "admin" | "staff" };

type Section = "catalog" | "customers" | "stock";

const NAV_LABELS: Record<Section, string> = {
  catalog: "Catálogo",
  customers: "Clientes",
  stock: "Stock",
};

const NAV_ICONS: Record<Section, string> = {
  catalog: "menu_book",
  customers: "group",
  stock: "inventory_2",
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

  return (
    <main className="mx-auto min-h-dvh max-w-[390px] bg-surface pb-24 text-on-surface">
      <Routes>
        <Route path="/catalog" element={<CatalogScreen role={session.role} />} />
        <Route path="/services/:serviceId" element={<ServiceDetail role={session.role} />} />
        <Route path="/customers" element={<CustomerPanel />} />
        <Route path="/customers/new" element={<NewCustomerPage />} />
        <Route path="/customers/:customerId" element={<CustomerProfile />} />
        <Route path="/customers/:customerId/edit" element={<EditCustomerPage />} />
        <Route path="/customers/:customerId/bikes/new" element={<NewBikePage />} />
        <Route path="/bikes/:bikeId" element={<BikeDetail />} />
        <Route path="/bikes/:bikeId/edit" element={<EditBikePage />} />
        <Route path="/bikes/:bikeId/jobs/new" element={<NewJobPage />} />
        <Route path="/jobs/:jobId" element={<JobDetail role={session.role} />} />
        <Route
          path="/stock"
          element={
            session.role === "admin" ? (
              <StockPanel />
            ) : (
              <Navigate to="/catalog" replace />
            )
          }
        />
        <Route
          path="/stock/:supplyId"
          element={session.role === "admin" ? <SupplyDetail /> : <Navigate to="/catalog" replace />}
        />
        <Route
          path="/stock/:supplyId/purchase"
          element={session.role === "admin" ? <PurchasePage /> : <Navigate to="/catalog" replace />}
        />
        <Route
          path="/stock/:supplyId/adjust"
          element={session.role === "admin" ? <AdjustPage /> : <Navigate to="/catalog" replace />}
        />
        <Route path="*" element={<Navigate to="/catalog" replace />} />
      </Routes>

      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 left-1/2 z-50 flex w-full max-w-[390px] -translate-x-1/2 items-center justify-around bg-surface-container-lowest px-2 py-1 shadow-sm"
      >
        {sections.map((s) => (
          <NavLink
            key={s}
            to={`/${s}`}
            className={({ isActive }) =>
              `flex min-h-11 min-w-11 flex-col items-center justify-center rounded-xl px-4 py-2 transition-transform duration-150 active:scale-95 ${
                isActive
                  ? "bg-primary-container font-semibold text-on-primary-container"
                  : "text-on-surface-variant hover:bg-surface-container"
              }`
            }
          >
            <span className="material-symbols-outlined" aria-hidden="true">{NAV_ICONS[s]}</span>
            <span className="mt-0.5 text-label-md">{NAV_LABELS[s]}</span>
          </NavLink>
        ))}
      </nav>
    </main>
  );
}
