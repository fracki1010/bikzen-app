import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { apiJson, ApiRequestError } from "../../lib/api";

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
  initial: BikeFields;
  onSave: (fields: { brand: string; model: string; identifier: string | null }) => Promise<string>;
}

function BikeForm({ title, backTo, initial, onSave }: BikeFormProps) {
  const navigate = useNavigate();
  const [brand, setBrand] = useState(initial.brand);
  const [model, setModel] = useState(initial.model);
  const [identifier, setIdentifier] = useState(initial.identifier);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (brand.trim() === "") return setError("Brand is required.");
    if (model.trim() === "") return setError("Model is required.");
    setError(null);
    setSaving(true);
    try {
      const id = await onSave({
        brand: brand.trim(),
        model: model.trim(),
        identifier: identifier.trim() === "" ? null : identifier.trim(),
      });
      navigate(`/bikes/${id}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "The bike could not be saved.");
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to={backTo} className="flex min-h-11 items-center text-neutral-600">
        ← Back
      </Link>
      <h2 className="text-xl font-semibold">{title}</h2>

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          Brand
          <input className="min-h-11 rounded border px-2" value={brand} onChange={(e) => setBrand(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Model
          <input className="min-h-11 rounded border px-2" value={model} onChange={(e) => setModel(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Identifier
          <input
            className="min-h-11 rounded border px-2"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </label>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded bg-neutral-900 px-4 text-white disabled:opacity-50"
        >
          Save bike
        </button>
      </form>
    </section>
  );
}

export function NewBikePage() {
  const { customerId = "" } = useParams();
  const queryClient = useQueryClient();

  return (
    <BikeForm
      title="New bike"
      backTo={`/customers/${customerId}`}
      initial={{ brand: "", model: "", identifier: "" }}
      onSave={async (fields) => {
        const { id } = await apiJson<{ id: string }>("/api/bikes", {
          method: "POST",
          body: JSON.stringify({ customerId, ...fields }),
        });
        await queryClient.invalidateQueries({ queryKey: ["customerBikes", customerId] });
        return id;
      }}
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

  if (bike.isPending) return <p className="p-4">Loading bike…</p>;
  if (bike.isError) return <p className="p-4" role="alert">Could not load bike.</p>;

  return (
    <BikeForm
      key={bike.data.id}
      title="Edit bike"
      backTo={`/bikes/${bikeId}`}
      initial={{ brand: bike.data.brand, model: bike.data.model, identifier: bike.data.identifier ?? "" }}
      onSave={async (fields) => {
        await apiJson(`/api/bikes/${bikeId}`, { method: "PATCH", body: JSON.stringify(fields) });
        await queryClient.invalidateQueries({ queryKey: ["bike", bikeId] });
        return bikeId;
      }}
    />
  );
}
