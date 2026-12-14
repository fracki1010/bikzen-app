import { useState } from "react";
import { useNavigate } from "react-router";
import { BrandHeader } from "../../components/BrandHeader";
import { applyTheme, getTheme, type ThemeChoice } from "../../lib/theme";

interface ProfilePageProps {
  role: "admin" | "staff";
  onSignOut: () => Promise<void>;
}

const ROLE_LABELS = { admin: "Administrador", staff: "Personal" } as const;
const THEME_OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

export function ProfilePage({ role, onSignOut }: ProfilePageProps) {
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeChoice>(getTheme);

  function chooseTheme(choice: ThemeChoice) {
    setTheme(choice);
    applyTheme(choice);
  }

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
      <div className="flex flex-col gap-5 px-4 pt-4 pb-6 lg:mx-auto lg:max-w-2xl">
        <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">Perfil</h1>

        <section className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <span className="text-body-lg text-on-surface-variant">Rol</span>
          <span className="text-body-lg font-medium text-on-surface">{ROLE_LABELS[role]}</span>
        </section>

        <section className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <h2 className="text-label-lg text-on-surface-variant">Tema</h2>
          <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-2">
            {THEME_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={theme === option.value}
                onClick={() => chooseTheme(option.value)}
                className={`min-h-11 rounded-lg text-label-lg font-medium transition-colors ${
                  theme === option.value
                    ? "bg-primary-container text-on-primary"
                    : "bg-surface-container text-on-surface"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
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
