import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { apiJson, ApiRequestError } from "../../lib/api";

interface CustomerFields {
  name: string;
  phone: string;
  active: boolean;
}

interface CustomerDetail extends CustomerFields {
  id: string;
}

interface CustomerFormProps {
  title: string;
  backTo: string;
  backLabel: string;
  initial: CustomerFields;
  showActive: boolean;
  onSave: (fields: CustomerFields) => Promise<string>;
  // Embedded forms live inside a drawer: no page header, inline submit, and the caller decides what happens after saving.
  embedded?: boolean;
  onDone?: (id: string) => void;
}

const REQUIRED = "Este campo es obligatorio";

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:outline-none focus:ring-2";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="flex items-center gap-1 pt-0.5 text-body-sm text-error">
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">error</span>
      <span>{message}</span>
    </p>
  );
}

function CustomerForm({ title, backTo, backLabel, initial, showActive, onSave, embedded = false, onDone }: CustomerFormProps) {
  const navigate = useNavigate();
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [active, setActive] = useState(initial.active);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const errors = {
      name: name.trim() === "" ? REQUIRED : undefined,
      phone: phone.trim() === "" ? REQUIRED : undefined,
    };
    setFieldErrors(errors);
    if (errors.name || errors.phone) return;
    setServerError(null);
    setSaving(true);
    try {
      const id = await onSave({ name: name.trim(), phone: phone.trim(), active });
      if (onDone) onDone(id);
      else navigate(`/customers/${id}`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "DUPLICATE") {
        setFieldErrors({ phone: "Ya existe un cliente activo con este teléfono." });
      } else {
        setServerError(err instanceof ApiRequestError ? err.message : "No se pudo guardar el cliente.");
      }
      setSaving(false);
    }
  }

  const fieldTone = (invalid: boolean) =>
    invalid ? "border-error focus:border-error focus:ring-error/20" : "border-outline-variant focus:border-primary focus:ring-primary/20";

  return (
    <>
      {!embedded && (
        <header className="sticky top-0 z-40 flex items-center bg-surface/85 backdrop-blur-md px-4 py-2">
          <Link
            to={backTo}
            className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95"
          >
            <span className="material-symbols-outlined text-[24px]">arrow_back</span>
            <span className="text-headline-sm font-bold tracking-tight">{backLabel}</span>
          </Link>
        </header>
      )}

      <form onSubmit={onSubmit} noValidate className={`flex flex-col gap-5 ${embedded ? "pb-2" : "px-4 pt-4 pb-36"}`}>
        {!embedded && <h1 className="text-headline-lg text-on-surface">{title}</h1>}

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="nombre" className="text-label-lg text-on-surface">
              Nombre
            </label>
            <input
              id="nombre"
              name="nombre"
              type="text"
              placeholder="Ej: Martín González"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "nombre-error" : undefined}
              className={`${FIELD} ${fieldTone(Boolean(fieldErrors.name))}`}
            />
            <FieldError id="nombre-error" message={fieldErrors.name} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="telefono" className="text-label-lg text-on-surface">
              Teléfono
            </label>
            <input
              id="telefono"
              name="telefono"
              type="tel"
              inputMode="tel"
              placeholder="261 555-1234"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={Boolean(fieldErrors.phone)}
              aria-describedby={fieldErrors.phone ? "telefono-error" : undefined}
              className={`${FIELD} ${fieldTone(Boolean(fieldErrors.phone))}`}
            />
            <FieldError id="telefono-error" message={fieldErrors.phone} />
          </div>

          {showActive && (
            <label className="flex min-h-11 items-center gap-2 text-body-md text-on-surface">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="size-5 accent-primary"
              />
              Activo
            </label>
          )}
        </section>

        {serverError && (
          <p role="alert" className="text-body-sm text-error">
            {serverError}
          </p>
        )}

        <div
          className={
            embedded
              ? "pt-2"
              : "fixed inset-x-0 bottom-[72px] z-40 bg-surface/90 px-4 py-3 backdrop-blur-sm lg:bottom-0 lg:left-60"
          }
        >
          <button
            type="submit"
            disabled={saving}
            className="flex h-12 min-h-11 w-full items-center justify-center rounded-xl bg-primary-container text-label-lg text-on-primary shadow-card transition-all duration-150 hover:bg-primary active:scale-[0.98] disabled:opacity-50"
          >
            Guardar cliente
          </button>
        </div>
      </form>
    </>
  );
}

function useCreateCustomer() {
  const queryClient = useQueryClient();
  return async ({ name, phone }: CustomerFields) => {
    const { id } = await apiJson<{ id: string }>("/api/customers", {
      method: "POST",
      body: JSON.stringify({ name, phone }),
    });
    await queryClient.invalidateQueries({ queryKey: ["customers"] });
    return id;
  };
}

export function NewCustomerPage() {
  const onSave = useCreateCustomer();
  return (
    <CustomerForm
      title="Nuevo cliente"
      backTo="/customers"
      backLabel="Clientes"
      initial={{ name: "", phone: "", active: true }}
      showActive={false}
      onSave={onSave}
    />
  );
}

// The same form inside a drawer: the caller receives the new customer's id.
export function NewCustomerDrawerForm({ onDone }: { onDone: (id: string) => void }) {
  const onSave = useCreateCustomer();
  return (
    <CustomerForm
      title="Nuevo cliente"
      backTo="/customers"
      backLabel="Clientes"
      initial={{ name: "", phone: "", active: true }}
      showActive={false}
      onSave={onSave}
      embedded
      onDone={onDone}
    />
  );
}

export function EditCustomerPage() {
  const { customerId = "" } = useParams();
  const queryClient = useQueryClient();

  const customer = useQuery({
    queryKey: ["customer", customerId],
    queryFn: () => apiJson<CustomerDetail>(`/api/customers/${customerId}`),
  });

  if (customer.isPending) return <p className="p-4">Cargando cliente…</p>;
  if (customer.isError) return <p className="p-4 text-error" role="alert">No se pudo cargar el cliente.</p>;

  return (
    <CustomerForm
      key={customer.data.id}
      title="Editar cliente"
      backTo={`/customers/${customerId}`}
      backLabel="Volver"
      initial={{ name: customer.data.name, phone: customer.data.phone, active: customer.data.active }}
      showActive
      onSave={async (fields) => {
        await apiJson(`/api/customers/${customerId}`, { method: "PATCH", body: JSON.stringify(fields) });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["customer", customerId] }),
          queryClient.invalidateQueries({ queryKey: ["customers"] }),
        ]);
        return customerId;
      }}
    />
  );
}
