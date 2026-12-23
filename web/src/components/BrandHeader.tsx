import { Link } from "react-router";
import { BrandLogo } from "./BrandLogo";

// Top bar shared by the main sections (Catálogo, Clientes, Bicicletas, Stock).
// On desktop the sidebar already shows the brand and the profile link, so this bar is hidden.
export function BrandHeader() {
  return (
    <header className="sticky top-0 z-40 flex min-h-14 items-center gap-3 bg-surface/85 backdrop-blur-md px-4 py-2 lg:hidden">
      <BrandLogo className="size-9" />
      <span className="font-brand text-headline-md font-bold tracking-tight text-on-surface">Bikzen</span>
      <Link
        to="/perfil"
        aria-label="Perfil"
        className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded-xl text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
      >
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">account_circle</span>
      </Link>
    </header>
  );
}
