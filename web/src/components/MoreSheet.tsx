import { NavLink } from "react-router";

export interface MoreItem {
  to: string;
  label: string;
  icon: string;
}

// Side sheet opened from the bottom nav "Más" item. Lists the screens that do not fit in the bottom bar.
export function MoreSheet({ items, onClose }: { items: MoreItem[]; onClose: () => void }) {
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-40 bg-on-surface/40 backdrop-blur-[1px]" />
      <aside
        aria-label="Menú Más"
        aria-modal="true"
        role="dialog"
        className="fixed top-0 right-0 bottom-0 z-50 flex w-[82%] max-w-sm flex-col justify-between rounded-l-xl bg-surface-container-lowest shadow-xl"
      >
        <div className="flex flex-col">
          <div className="flex items-center justify-between px-5 pt-5 pb-4">
            <h1 className="font-headline-md text-headline-md font-bold tracking-tight text-on-surface">Más</h1>
            <button
              type="button"
              aria-label="Cerrar menú"
              onClick={onClose}
              className="flex min-h-[44px] w-11 min-w-[44px] items-center justify-center rounded-xl text-on-surface-variant hover:bg-surface-container active:scale-95 transition-transform duration-150"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          <nav aria-label="Opciones adicionales" className="space-y-1.5 px-3">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex min-h-[48px] items-center gap-3.5 rounded-xl px-3.5 transition-all duration-150 active:scale-[0.99] ${
                    isActive
                      ? "bg-primary-fixed/50 text-primary"
                      : "text-on-surface-variant hover:bg-surface-container"
                  }`
                }
              >
                <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
                <span className="font-body-lg text-body-lg font-medium">{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
        <footer className="px-6 py-5">
          <p className="font-label-md text-label-md text-outline">Bikzen</p>
        </footer>
      </aside>
    </>
  );
}
