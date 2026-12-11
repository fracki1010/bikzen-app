import { useState, type ReactNode } from "react";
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
    <main className="min-h-dvh bg-white text-slate-900">
      <nav className="flex gap-2 overflow-x-auto border-b p-2" aria-label="Sections">
        {sections.map((s) => (
          <NavLink
            key={s}
            to={`/${s}`}
            className={({ isActive }) =>
              `flex min-h-11 items-center rounded px-3 ${isActive ? "bg-neutral-900 text-white" : "bg-neutral-100"}`
            }
          >
            {LABELS[s]}
          </NavLink>
        ))}
      </nav>

      <Routes>
        <Route path="/catalog" element={<Page title={LABELS.catalog}><CatalogScreen role={session.role} /></Page>} />
        <Route path="/services/:serviceId" element={<ServiceDetail role={session.role} />} />
        <Route path="/customers" element={<Page title={LABELS.customers}><CustomerPanel /></Page>} />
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
              <Page title={LABELS.stock}><StockPanel /></Page>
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
    </main>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="px-4 pt-4 text-xl font-semibold">{title}</h1>
      {children}
    </>
  );
}
