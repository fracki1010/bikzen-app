import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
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

// Shared by the account sale and the debt payment; same key as the customers list.
export function useCustomerBalance(customerId: string | null) {
  return useQuery({
    queryKey: ["customerBalance", customerId],
    queryFn: () => apiJson<Balance>(`/api/customers/${customerId}/balance`),
    enabled: customerId !== null,
  });
}

// Customer block of the counter: search by name or phone, tap to select, or create the customer when nobody matches.
export function CustomerPicker({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: PickerCustomer | null;
  onSelect: (customer: PickerCustomer | null) => void;
}) {
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => apiJson<PickerCustomer[]>("/api/customers"),
  });
  const balance = useCustomerBalance(selected?.id ?? null);

  // shortcut: filters the customers loaded in memory; past a few thousand customers, query the server instead.
  const matches = useMemo(() => {
    const text = term.trim().toLowerCase();
    const digits = text.replace(/\D/g, "");
    if (text === "") return [];
    return (customers.data ?? [])
      .filter((c) => c.name.toLowerCase().includes(text) || (digits.length >= 2 && c.phone.includes(digits)))
      .slice(0, 6);
  }, [customers.data, term]);

  const create = useMutation({
    mutationFn: async () => {
      const response = await apiFetch("/api/customers", {
        method: "POST",
        body: JSON.stringify({ name: newName.trim(), phone: newPhone.trim() }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new ApiRequestError(response.status, "UNKNOWN", body?.message ?? "No se pudo crear el cliente.");
      }
      return (await response.json()) as { id: string };
    },
    onSuccess: async (result) => {
      setCreateError(null);
      onSelect({ id: result.id, name: newName.trim(), phone: newPhone.trim(), active: true });
      setNewName("");
      setNewPhone("");
      setTerm("");
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => setCreateError(err instanceof ApiRequestError ? err.message : "No se pudo crear el cliente."),
  });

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
        <span className="text-body-sm text-on-surface-variant">
          {balance.data
            ? `Saldo: ${formatMoney(balance.data.balanceCents)}`
            : balance.isError
              ? "No se pudo cargar el saldo."
              : "Cargando saldo..."}
        </span>
      </div>
    );
  }

  const canCreate = newName.trim() !== "" && newPhone.trim() !== "" && !create.isPending;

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
      {term.trim() !== "" && matches.length === 0 && !customers.isPending && (
        <p className="text-body-sm text-on-surface-variant">No encontramos a ese cliente.</p>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-outline-variant/40 bg-surface-container-low p-4">
        <h3 className="text-label-lg font-semibold text-on-surface">Crear cliente</h3>
        <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
          <span>
            Nombre <span className="text-error">*</span>
          </span>
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ej. Juan Pérez"
            className={INPUT}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-label-lg text-on-surface">
          <span>Teléfono</span>
          <input
            type="tel"
            inputMode="tel"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="Ej. 11 2345-6789"
            className={INPUT}
          />
        </label>
        {createError && (
          <p role="alert" className="text-body-sm text-error">
            {createError}
          </p>
        )}
        <button
          type="button"
          disabled={!canCreate}
          onClick={() => create.mutate()}
          className="min-h-11 w-full rounded-xl bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
        >
          Guardar cliente
        </button>
      </div>
    </div>
  );
}
