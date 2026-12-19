import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { apiJson, ApiRequestError } from "../../lib/api";
import { FieldError } from "../../components/FieldError";

interface BikeFields {
  brand: string;
  model: string;
  identifier: string;
}

interface BikeDetail {
  id: string;
  brand: string;
  model: string;
  identifier: string | null;
}

interface BikeFormProps {
  title: string;
  backTo: string;
  backLabel: string;
  initial: BikeFields;
  onSave: (fields: { brand: string; model: string; identifier: string | null }) => Promise<string>;
  // Embedded forms live inside a drawer: no page header, inline submit, and the caller decides what happens after saving.
  embedded?: boolean;
  onDone?: (id: string) => void;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:outline-none focus:ring-2";

function BikeForm({ title, backTo, backLabel, initial, onSave, embedded = false, onDone }: BikeFormProps) {
  const navigate = useNavigate();
  const [brand, setBrand] = useState(initial.brand);
  const [model, setModel] = useState(initial.model);
  const [identifier, setIdentifier] = useState(initial.identifier);
  const [fieldErrors, setFieldErrors] = useState<{ brand?: string; model?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const errors = {
      brand: brand.trim() === "" ? "La marca es obligatoria." : undefined,
      model: model.trim() === "" ? "El modelo es obligatorio." : undefined,
    };
    setFieldErrors(errors);
    if (errors.brand || errors.model) return;
    setServerError(null);
    setSaving(true);
    try {
      const id = await onSave({
        brand: brand.trim(),
        model: model.trim(),
        identifier: identifier.trim() === "" ? null : identifier.trim(),
      });
      if (onDone) onDone(id);
      else navigate(`/bikes/${id}`);
    } catch (err) {
      setServerError(err instanceof ApiRequestError ? err.message : "No se pudo guardar la bici.");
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
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">arrow_back</span>
            <span className="text-headline-sm font-bold tracking-tight">{backLabel}</span>
          </Link>
        </header>
      )}

      <form onSubmit={onSubmit} noValidate className={`flex flex-col gap-5 ${embedded ? "pb-2" : "px-4 pt-4 pb-36"}`}>
        {!embedded && <h1 className="text-headline-lg text-on-surface">{title}</h1>}

        <section className="flex flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="marca" className="text-label-lg text-on-surface">
              Marca
            </label>
            <input
              id="marca"
              name="marca"
              type="text"
              placeholder="Ej: Venzo"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              aria-invalid={Boolean(fieldErrors.brand)}
              aria-describedby={fieldErrors.brand ? "marca-error" : undefined}
              className={`${FIELD} ${fieldTone(Boolean(fieldErrors.brand))}`}
            />
            <FieldError id="marca-error" message={fieldErrors.brand} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="modelo" className="text-label-lg text-on-surface">
              Modelo
            </label>
            <input
              id="modelo"
              name="modelo"
              type="text"
              placeholder="Ej: Urban"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              aria-invalid={Boolean(fieldErrors.model)}
              aria-describedby={fieldErrors.model ? "modelo-error" : undefined}
              className={`${FIELD} ${fieldTone(Boolean(fieldErrors.model))}`}
            />
            <FieldError id="modelo-error" message={fieldErrors.model} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="identificador" className="text-label-lg text-on-surface">
              Identificador
            </label>
            <input
              id="identificador"
              name="identificador"
              type="text"
              placeholder="Ej: número de cuadro o color"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className={`${FIELD} border-outline-variant focus:border-primary focus:ring-primary/20`}
            />
          </div>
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
            Guardar bici
          </button>
        </div>
      </form>
    </>
  );
}

function useCreateBike(customerId: string) {
  const queryClient = useQueryClient();
  return async (fields: { brand: string; model: string; identifier: string | null }) => {
    const { id } = await apiJson<{ id: string }>("/api/bikes", {
      method: "POST",
      body: JSON.stringify({ customerId, ...fields }),
    });
    await queryClient.invalidateQueries({ queryKey: ["customerBikes", customerId] });
    return id;
  };
}

export function NewBikePage() {
  const { customerId = "" } = useParams();
  const onSave = useCreateBike(customerId);

  return (
    <BikeForm
      title="Nueva bici"
      backTo={`/customers/${customerId}`}
      backLabel="Cliente"
      initial={{ brand: "", model: "", identifier: "" }}
      onSave={onSave}
    />
  );
}

// The same form inside a drawer of the customer's profile: the caller receives the new bike's id.
export function NewBikeDrawerForm({ customerId, onDone }: { customerId: string; onDone: (id: string) => void }) {
  const onSave = useCreateBike(customerId);
  return (
    <BikeForm
      title="Nueva bici"
      backTo={`/customers/${customerId}`}
      backLabel="Cliente"
      initial={{ brand: "", model: "", identifier: "" }}
      onSave={onSave}
      embedded
      onDone={onDone}
    />
  );
}

export function EditBikePage() {
  const { bikeId = "" } = useParams();
  const queryClient = useQueryClient();

  const bike = useQuery({
    queryKey: ["bike", bikeId],
    queryFn: () => apiJson<BikeDetail>(`/api/bikes/${bikeId}`),
  });

  if (bike.isPending) return <p className="p-4">Cargando bici…</p>;
  if (bike.isError) return <p className="p-4 text-error" role="alert">No se pudo cargar la bici.</p>;

  return (
    <BikeForm
      key={bike.data.id}
      title="Editar bici"
      backTo={`/bikes/${bikeId}`}
      backLabel="Volver"
      initial={{ brand: bike.data.brand, model: bike.data.model, identifier: bike.data.identifier ?? "" }}
      onSave={async (fields) => {
        await apiJson(`/api/bikes/${bikeId}`, { method: "PATCH", body: JSON.stringify(fields) });
        await queryClient.invalidateQueries({ queryKey: ["bike", bikeId] });
        return bikeId;
      }}
    />
  );
}
