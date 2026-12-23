import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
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

const INPUT =
  "h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const DEFAULT_CUSTOMER_ID = "consumidor-final";

// Shared by the account sale and the debt payment; same key as the customers list.
export function useCustomerBalance(customerId: string | null) {
  return useQuery({
    queryKey: ["customerBalance", customerId],
    queryFn: () => apiJson<Balance>(`/api/customers/${customerId}/balance`),
    enabled: customerId !== null,
  });
}

// Chooses an existing customer. Creating one happens on the customer pages, never at the counter.
export function CustomerPicker({
  label,
  selected,
  onSelect,
  onBalanceClick,
}: {
  label: string;
  selected: PickerCustomer | null;
  onSelect: (customer: PickerCustomer | null) => void;
  // When given, the balance becomes a button that opens the customer's debts.
  onBalanceClick?: () => void;
}) {
  const [term, setTerm] = useState("");
  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => apiJson<PickerCustomer[]>("/api/customers"),
  });
  const balance = useCustomerBalance(selected?.id ?? null);

  // shortcut: filters the customers loaded in memory; past a few thousand customers, query the server instead.
  // With no text, the first matches are shown so the common picks need no typing; the generic customer leads.
  const matches = useMemo(() => {
    const text = term.trim().toLowerCase();
    const digits = text.replace(/\D/g, "");
    const all = [...(customers.data ?? [])].sort((a, b) =>
      a.id === DEFAULT_CUSTOMER_ID ? -1 : b.id === DEFAULT_CUSTOMER_ID ? 1 : a.name.localeCompare(b.name, "es"),
    );
    const filtered =
      text === ""
        ? all
        : all.filter((c) => c.name.toLowerCase().includes(text) || (digits.length >= 2 && c.phone.includes(digits)));
    return filtered.slice(0, 6);
  }, [customers.data, term]);

  if (selected) {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary-container/60 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-secondary-container">
              person
            </span>
            <span className="truncate text-body-lg font-medium text-on-secondary-fixed">{selected.name}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setTerm("");
            }}
            className="min-h-11 shrink-0 rounded-lg px-3 text-label-lg font-semibold text-primary hover:bg-secondary-container"
          >
            Cambiar
          </button>
        </div>
        {selected.id !== DEFAULT_CUSTOMER_ID &&
          (onBalanceClick && balance.data ? (
            <button
              type="button"
              onClick={onBalanceClick}
              className="min-h-11 self-start rounded-lg px-1 text-left text-body-sm font-semibold text-primary underline-offset-2 hover:underline"
            >
              {`Saldo: ${formatMoney(balance.data.balanceCents)}`}
            </button>
          ) : (
            <span className="text-body-sm text-on-surface-variant">
              {balance.data
                ? `Saldo: ${formatMoney(balance.data.balanceCents)}`
                : balance.isError
                  ? "No se pudo cargar el saldo."
                  : "Cargando saldo..."}
            </span>
          ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        type="search"
        aria-label={`Buscar ${label.toLowerCase()} por nombre o teléfono`}
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Nombre o teléfono"
        className={INPUT}
      />
      {customers.isError && (
        <p role="alert" className="text-body-sm text-error">
          No se pudieron cargar los clientes.
        </p>
      )}
      {/* Before typing, desktop shows three suggestions: the sale panel has to fit beside the search. */}
      {matches.length > 0 && (
        <ul
          aria-label={`Resultados de ${label}`}
          className={`flex flex-col gap-1.5 ${term.trim() === "" ? "lg:[&>li:nth-child(n+4)]:hidden" : ""}`}
        >
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c)}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 text-left text-body-md text-on-surface"
              >
                <span className="min-w-0 truncate">{c.name}</span>
                {c.phone && <span className="shrink-0 text-body-sm text-on-surface-variant">{c.phone}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {term.trim() !== "" && matches.length === 0 && !customers.isPending && (
        <p className="text-body-sm text-on-surface-variant">
          No encontramos a ese cliente.{" "}
          <Link to="/customers/new" className="font-semibold text-primary underline-offset-2 hover:underline">
            Crealo en Clientes
          </Link>
          .
        </p>
      )}
    </div>
  );
}
