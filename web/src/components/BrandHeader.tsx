// Top bar shared by the main sections (Catálogo, Clientes, Stock).
export function BrandHeader() {
  return (
    <header className="sticky top-0 z-40 flex min-h-14 items-center gap-3 bg-surface-container-low px-4 py-2">
      <span className="material-symbols-outlined text-primary" aria-hidden="true">
        pedal_bike
      </span>
      <span className="text-headline-md font-bold tracking-tight text-on-surface">Bikzen</span>
    </header>
  );
}
