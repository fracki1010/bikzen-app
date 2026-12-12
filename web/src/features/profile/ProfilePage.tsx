import { useState } from "react";
import { useNavigate } from "react-router";
import { BrandHeader } from "../../components/BrandHeader";

interface ProfilePageProps {
  role: "admin" | "staff";
  onSignOut: () => Promise<void>;
}

const ROLE_LABELS = { admin: "Administrador", staff: "Personal" } as const;

export function ProfilePage({ role, onSignOut }: ProfilePageProps) {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setError(null);
    setSigningOut(true);
    try {
      await onSignOut();
      // Leaving /perfil keeps the next sign-in from landing on the profile page.
      navigate("/catalog", { replace: true });
    } catch {
      setError("No se pudo cerrar la sesión. Probá de nuevo.");
      setSigningOut(false);
    }
  }

  return (
    <>
      <BrandHeader />
      <div className="flex flex-col gap-5 px-4 pt-4 pb-6">
        <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Perfil</h1>

        <section className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <span className="text-body-lg text-on-surface-variant">Rol</span>
          <span className="text-body-lg font-medium text-on-surface">{ROLE_LABELS[role]}</span>
        </section>

        {error && (
          <p role="alert" className="text-body-sm text-error">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onClick}
          disabled={signingOut}
          className="flex h-12 min-h-11 items-center justify-center rounded-xl border border-error text-label-lg font-semibold text-error transition-transform active:scale-[0.99] disabled:opacity-50"
        >
          Cerrar sesión
        </button>
      </div>
    </>
  );
}
