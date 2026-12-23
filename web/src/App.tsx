import { useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router";
import { PublicSharePage } from "./features/share/PublicSharePage";
import { BikesPanel } from "./features/customers/BikesPanel";
import { CatalogScreen } from "./features/catalog/CatalogScreen";
import { ServiceDetail } from "./features/catalog/ServiceDetail";
import { CustomerDesk } from "./features/customers/CustomerDesk";
import { BikeDetail } from "./features/customers/BikeDetail";
import { JobDetail } from "./features/customers/JobDetail";
import { NewJobPage } from "./features/customers/NewJobPage";
import { StockPanel } from "./features/inventory/StockPanel";
import { SupplyDetail } from "./features/inventory/SupplyDetail";
import { EditCustomerPage, NewCustomerPage } from "./features/customers/CustomerForms";
import { EditBikePage, NewBikePage } from "./features/customers/BikeForms";
import { EditServicePage, NewServicePage } from "./features/catalog/NewServicePage";
import { NewSupplyPage } from "./features/inventory/NewSupplyPage";
import { ProfilePage } from "./features/profile/ProfilePage";
import { EmpresasScreen } from "./features/superadmin/EmpresasScreen";
import { PuestoScreen } from "./features/sales/PuestoScreen";
import { CajaDetail, CajaScreen, MovementsScreen, SessionsScreen } from "./features/sales/CajaScreen";
import { SalesScreen } from "./features/sales/SalesScreen";
import { DebtsScreen } from "./features/sales/DebtsScreen";
import { MoreSheet, type MoreItem } from "./components/MoreSheet";

export type Session =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "platform" }
  | { status: "signed-in"; role: "admin" | "staff" };

type Section = "catalog" | "customers" | "bikes" | "stock" | "puesto" | "caja" | "deudas";

const NAV_LABELS: Record<Section, string> = {
  catalog: "Catálogo",
  customers: "Clientes",
  bikes: "Bicicletas",
  stock: "Stock",
  puesto: "Puesto",
  caja: "Caja",
  deudas: "Deudas",
};

const NAV_ICONS: Record<Section, string> = {
  catalog: "menu_book",
  customers: "group",
  bikes: "pedal_bike",
  stock: "inventory_2",
  puesto: "point_of_sale",
  caja: "account_balance_wallet",
  deudas: "receipt_long",
};

// Jobs are reached from a bike, so they belong to the Bicicletas tab; customer screens belong to Clientes.
function sectionFor(pathname: string): Section | null {
  if (pathname.startsWith("/catalog") || pathname.startsWith("/services")) return "catalog";
  if (/^\/customers(\/|$)/.test(pathname)) return "customers";
  if (/^\/(bikes|jobs)(\/|$)/.test(pathname)) return "bikes";
  if (pathname.startsWith("/stock")) return "stock";
  if (pathname.startsWith("/puesto")) return "puesto";
  if (pathname.startsWith("/caja")) return "caja";
  if (pathname.startsWith("/deudas")) return "deudas";
  return null;
}

// Stock and the counter are admin-only: staff never sees those tabs, and the API rejects them anyway.
function sectionsFor(role: "admin" | "staff"): Section[] {
  return role === "admin"
    ? ["catalog", "customers", "bikes", "stock", "puesto", "caja", "deudas"]
    : ["catalog", "customers", "bikes"];
}

// The bottom bar keeps the most used screens; the rest open from "Más".
function bottomSectionsFor(role: "admin" | "staff"): Section[] {
  return role === "admin" ? ["puesto", "bikes", "stock"] : ["catalog", "bikes"];
}

function moreSectionsFor(role: "admin" | "staff"): Section[] {
  return role === "admin" ? ["catalog", "customers", "caja", "deudas"] : ["customers"];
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
      setError("El email o la contraseña no son válidos.");
    }
  }

  const field =
    "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3.5 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

  return (
    <form
      onSubmit={onSubmit}
      className="flex w-full max-w-sm flex-col gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-card"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-email" className="text-label-lg text-on-surface">
          Email
        </label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          className={field}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-password" className="text-label-lg text-on-surface">
          Contraseña
        </label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          className={field}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-body-sm text-error">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="flex h-12 min-h-11 items-center justify-center rounded-xl bg-primary-container text-label-lg font-semibold text-on-primary shadow-card transition-transform active:scale-[0.98]"
      >
        Iniciar sesión
      </button>
    </form>
  );
}

export function App({
  session,
  onSignIn,
  onSignOut,
}: {
  session: Session;
  onSignIn?: (email: string, password: string) => Promise<void>;
  onSignOut?: () => Promise<void>;
}) {
  // Owner links are public: they render before the session check and never ask for sign-in.
  const path = window.location.pathname;
  if (path.startsWith("/share/")) {
    return <PublicSharePage token={decodeURIComponent(path.slice("/share/".length))} />;
  }

  if (session.status === "loading") {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-surface">
        <img src="/bikzen-logo.svg" alt="" className="size-20" />
      </main>
    );
  }

  if (session.status === "signed-out") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-surface px-4 py-10 text-on-surface">
        <img src="/bikzen-logo.svg" alt="Logo de Bikzen" className="size-20" />
        <div className="text-center">
          <h1 className="text-headline-lg font-semibold tracking-tight">Bikzen</h1>
          <p className="mt-1 text-body-md text-on-surface-variant">Iniciá sesión para continuar</p>
        </div>
        {onSignIn && <SignInForm onSignIn={onSignIn} />}
      </main>
    );
  }

  if (session.status === "platform") {
    return <PlatformShell onSignOut={onSignOut} />;
  }

  return <SignedInShell role={session.role} onSignOut={onSignOut} />;
}

// Platform superadmin: a separate shell with company management only, no shop screens.
function PlatformShell({ onSignOut }: { onSignOut?: () => Promise<void> }) {
  return (
    <main className="min-h-dvh pb-10 text-on-surface lg:pl-60">
      <aside
        aria-label="Navegación lateral"
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:gap-1 lg:border-r lg:border-outline-variant/40 lg:bg-surface-container-lowest lg:px-3 lg:py-6"
      >
        <div className="mb-6 flex items-center gap-2.5 px-3">
          <img src="/bikzen-logo.svg" alt="" className="size-8" />
          <span className="text-headline-sm font-bold tracking-tight text-on-surface">Bikzen</span>
        </div>
        <NavLink
          to="/empresas"
          className="flex min-h-11 items-center gap-3 rounded-xl bg-primary-container px-3 py-2 text-label-lg font-semibold text-on-primary-container"
        >
          <span className="material-symbols-outlined" aria-hidden="true">domain</span>
          Empresas
        </NavLink>
        {onSignOut && (
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="mt-auto flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-label-lg text-on-surface-variant transition-colors hover:bg-surface-container"
          >
            <span className="material-symbols-outlined" aria-hidden="true">logout</span>
            Cerrar sesión
          </button>
        )}
      </aside>

      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 bg-surface/85 px-4 py-2 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2.5">
          <img src="/bikzen-logo.svg" alt="" className="size-8" />
          <span className="text-headline-sm font-bold tracking-tight">Bikzen</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-secondary-container px-2.5 py-0.5 text-label-md text-on-secondary-container">Superadmin</span>
          {onSignOut && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-11 rounded-lg px-3 text-label-lg text-on-surface-variant hover:bg-surface-container"
            >
              Salir
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto lg:max-w-5xl">
        <Routes>
          <Route path="/empresas" element={<EmpresasScreen />} />
          <Route path="*" element={<Navigate to="/empresas" replace />} />
        </Routes>
      </div>
    </main>
  );
}

function SignedInShell({ role, onSignOut }: { role: "admin" | "staff"; onSignOut?: () => Promise<void> }) {
  const location = useLocation();
  const sections = sectionsFor(role);
  const activeSection = sectionFor(location.pathname);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItems: MoreItem[] = [
    ...moreSectionsFor(role).map((s) => ({ to: `/${s}`, label: NAV_LABELS[s], icon: NAV_ICONS[s] })),
    ...(onSignOut ? [{ to: "/perfil", label: "Perfil", icon: "account_circle" }] : []),
  ];
  const moreActive = moreOpen || (activeSection !== null && moreSectionsFor(role).includes(activeSection));

  return (
    <main className="min-h-dvh pb-28 text-on-surface lg:pb-10 lg:pl-60">
      <aside
        aria-label="Navegación lateral"
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:gap-1 lg:border-r lg:border-outline-variant/40 lg:bg-surface-container-lowest lg:px-3 lg:py-6"
      >
        <div className="mb-6 flex items-center gap-2.5 px-3">
          <img src="/bikzen-logo.svg" alt="" className="size-8" />
          <span className="text-headline-sm font-bold tracking-tight text-on-surface">Bikzen</span>
        </div>
        {sections.map((s) => (
          <NavLink
            key={s}
            to={`/${s}`}
            className={() =>
              `flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-label-lg transition-colors ${
                s === activeSection
                  ? "bg-primary-container font-semibold text-on-primary-container"
                  : "text-on-surface-variant hover:bg-surface-container"
              }`
            }
          >
            <span className="material-symbols-outlined" aria-hidden="true">{NAV_ICONS[s]}</span>
            {NAV_LABELS[s]}
          </NavLink>
        ))}
        {onSignOut && (
          <NavLink
            to="/perfil"
            className={() =>
              `mt-auto flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-label-lg transition-colors ${
                location.pathname === "/perfil"
                  ? "bg-primary-container font-semibold text-on-primary-container"
                  : "text-on-surface-variant hover:bg-surface-container"
              }`
            }
          >
            <span className="material-symbols-outlined" aria-hidden="true">account_circle</span>
            Perfil
          </NavLink>
        )}
      </aside>

      <div key={location.pathname} className="animate-enter lg:mx-auto lg:max-w-6xl lg:px-6">
      <Routes>
        <Route path="/catalog" element={<CatalogScreen role={role} />} />
        <Route path="/services/:serviceId" element={<ServiceDetail role={role} />} />
        <Route path="/customers" element={<CustomerDesk role={role} />} />
        <Route path="/customers/new" element={<NewCustomerPage />} />
        <Route path="/customers/:customerId" element={<CustomerDesk role={role} />} />
        <Route path="/customers/:customerId/edit" element={<EditCustomerPage />} />
        <Route path="/bikes" element={<BikesPanel />} />
        <Route path="/customers/:customerId/bikes/new" element={<NewBikePage />} />
        <Route path="/bikes/:bikeId" element={<BikeDetail />} />
        <Route path="/bikes/:bikeId/edit" element={<EditBikePage />} />
        <Route path="/bikes/:bikeId/jobs/new" element={<NewJobPage />} />
        <Route path="/jobs/:jobId" element={<JobDetail role={role} />} />
        <Route
          path="/stock"
          element={
            role === "admin" ? (
              <StockPanel />
            ) : (
              <Navigate to="/catalog" replace />
            )
          }
        />
        <Route
          path="/stock/:supplyId"
          element={role === "admin" ? <SupplyDetail /> : <Navigate to="/catalog" replace />}
        />
        <Route
          path="/services/:serviceId/edit"
          element={role === "admin" ? <EditServicePage /> : <Navigate to="/catalog" replace />}
        />
        <Route
          path="/catalog/services/new"
          element={role === "admin" ? <NewServicePage /> : <Navigate to="/catalog" replace />}
        />
        <Route
          path="/stock/new"
          element={role === "admin" ? <NewSupplyPage /> : <Navigate to="/catalog" replace />}
        />
        <Route
          path="/puesto"
          element={role === "admin" ? <PuestoScreen /> : <Navigate to="/catalog" replace />}
        />
        <Route path="/caja" element={role === "admin" ? <CajaScreen /> : <Navigate to="/catalog" replace />} />
        <Route path="/caja/ventas" element={role === "admin" ? <SalesScreen /> : <Navigate to="/catalog" replace />} />
        <Route path="/caja/movimientos" element={role === "admin" ? <MovementsScreen /> : <Navigate to="/catalog" replace />} />
        <Route path="/caja/cajas" element={role === "admin" ? <SessionsScreen /> : <Navigate to="/catalog" replace />} />
        <Route path="/caja/:id" element={role === "admin" ? <CajaDetail /> : <Navigate to="/catalog" replace />} />
        <Route path="/deudas" element={role === "admin" ? <DebtsScreen /> : <Navigate to="/catalog" replace />} />
        <Route
          path="/perfil"
          element={onSignOut ? <ProfilePage role={role} onSignOut={onSignOut} /> : <Navigate to="/catalog" replace />}
        />
        <Route path="*" element={<Navigate to="/catalog" replace />} />
      </Routes>
      </div>

      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-lg items-center justify-around lg:hidden rounded-2xl bg-surface-container-lowest/85 px-2 py-1.5 shadow-float ring-1 ring-outline-variant/30 backdrop-blur-md"
      >
        {bottomSectionsFor(role).map((s) => (
          <NavLink
            key={s}
            to={`/${s}`}
            className={() =>
              `flex min-h-11 min-w-11 flex-col items-center justify-center rounded-xl px-4 py-2 transition-transform duration-150 active:scale-95 ${
                s === activeSection
                  ? "bg-primary-container font-semibold text-on-primary-container"
                  : "text-on-surface-variant hover:bg-surface-container"
              }`
            }
          >
            <span className="material-symbols-outlined" aria-hidden="true">{NAV_ICONS[s]}</span>
            <span className="mt-0.5 text-label-md">{NAV_LABELS[s]}</span>
          </NavLink>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center rounded-xl px-4 py-2 transition-transform duration-150 active:scale-95 ${
            moreActive
              ? "bg-primary-container font-semibold text-on-primary-container"
              : "text-on-surface-variant hover:bg-surface-container"
          }`}
        >
          <span className="material-symbols-outlined" aria-hidden="true">more_horiz</span>
          <span className="mt-0.5 text-label-md">Más</span>
        </button>
      </nav>
      {moreOpen && <MoreSheet items={moreItems} onClose={() => setMoreOpen(false)} />}
    </main>
  );
}
