import { useParams } from "react-router";
import { CustomerPanel } from "./CustomerPanel";
import { CustomerProfile } from "./CustomerProfile";
import type { Role } from "../catalog/CatalogScreen";

// /customers and /customers/:customerId share this screen.
// Phone: the list or the customer's file, one at a time (as before).
// Desktop (lg): the list stays on the left and the selected customer's file sits beside it.
export function CustomerDesk({ role }: { role?: Role }) {
  const { customerId } = useParams();
  const selected = Boolean(customerId);

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
      <div className={selected ? "hidden lg:block" : undefined}>
        <CustomerPanel />
      </div>
      <div>
        {selected ? (
          <CustomerProfile role={role} />
        ) : (
          <section
            aria-label="Ficha del cliente"
            className="hidden min-h-[60dvh] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-6 text-center lg:mx-4 lg:mt-4 lg:flex"
          >
            <div className="flex size-12 items-center justify-center rounded-full bg-surface-container-low text-on-surface-variant">
              <span className="material-symbols-outlined" aria-hidden="true">group</span>
            </div>
            <p className="text-body-md font-medium text-on-surface-variant">Elegí un cliente de la lista para ver su ficha</p>
          </section>
        )}
      </div>
    </div>
  );
}
