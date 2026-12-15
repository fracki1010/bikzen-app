import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiJson } from "../../lib/api";
import { formatMoney } from "../catalog/money";

export interface PickerCustomer {
  id: string;
  name: string;
  phone: string;
  active: boolean;
}

interface Balance {
  balanceCents: number;
}

const SEARCH =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-body-lg text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

// Shared by the account sale and the debt payment; same key as the customers list.
export function useCustomerBalance(customerId: string | null) {
  return useQuery({
    queryKey: ["customerBalance", customerId],
    queryFn: () => apiJson<Balance>(`/api/customers/${customerId}/balance`),
    enabled: customerId !== null,
  });
}

// Search by name or phone over the active customers, tap to select. Shows the selected customer's balance.
export function CustomerPicker({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: PickerCustomer | null;
  onSelect: (customer: PickerCustomer | null) => void;
}) {
  const [term, setTerm] = useState("");
  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => apiJson<PickerCustomer[]>("/api/customers"),
  });
  const balance = useCustomerBalance(selected?.id ?? null);

  const matches = useMemo(() => {
    const text = term.trim().toLowerCase();
    const digits = text.replace(/\D/g, "");
    if (text === "") return [];
    return (customers.data ?? [])
      .filter((c) => c.name.toLowerCase().includes(text) || (digits.length >= 2 && c.phone.includes(digits)))
      .slice(0, 6);
  }, [customers.data, term]);

  if (selected) {
    return (
      <div className="flex flex-col gap-1 rounded-lg border border-outline-variant bg-surface-container-lowest p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-body-lg font-semibold text-on-surface">{selected.name}</span>
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setTerm("");
            }}
            className="min-h-11 shrink-0 px-2 text-label-lg font-semibold text-primary"
          >
            Cambiar cliente
          </button>
        </div>
        <span className="text-body-sm text-on-surface-variant">
          {balance.data ? `Saldo: ${formatMoney(balance.data.balanceCents)}` : balance.isError ? "No se pudo cargar el saldo." : "Cargando saldo..."}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
        {label}
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Nombre o teléfono"
          className={SEARCH}
        />
      </label>
      {customers.isError && (
        <p role="alert" className="text-body-sm text-error">
          No se pudieron cargar los clientes.
        </p>
      )}
      {matches.length > 0 && (
        <ul aria-label={`Resultados de ${label}`} className="flex flex-col gap-1.5">
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c)}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 text-left text-body-md text-on-surface"
              >
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="shrink-0 text-body-sm text-on-surface-variant">{c.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
