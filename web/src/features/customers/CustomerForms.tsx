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
  initial: CustomerFields;
  showActive: boolean;
  onSave: (fields: CustomerFields) => Promise<string>;
}

function CustomerForm({ title, backTo, initial, showActive, onSave }: CustomerFormProps) {
  const navigate = useNavigate();
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [active, setActive] = useState(initial.active);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim() === "") return setError("Name is required.");
    if (phone.trim() === "") return setError("Phone is required.");
    setError(null);
    setSaving(true);
    try {
      const id = await onSave({ name: name.trim(), phone: phone.trim(), active });
      navigate(`/customers/${id}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "The customer could not be saved.");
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
          Name
          <input className="min-h-11 rounded border px-2" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Phone
          <input
            className="min-h-11 rounded border px-2"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        {showActive && (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active
          </label>
        )}

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded bg-neutral-900 px-4 text-white disabled:opacity-50"
        >
          Save customer
        </button>
      </form>
    </section>
  );
}

export function NewCustomerPage() {
  const queryClient = useQueryClient();

  return (
    <CustomerForm
      title="New customer"
      backTo="/customers"
      initial={{ name: "", phone: "", active: true }}
      showActive={false}
      onSave={async ({ name, phone }) => {
        const { id } = await apiJson<{ id: string }>("/api/customers", {
          method: "POST",
          body: JSON.stringify({ name, phone }),
        });
        await queryClient.invalidateQueries({ queryKey: ["customers"] });
        return id;
      }}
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

  if (customer.isPending) return <p className="p-4">Loading customer…</p>;
  if (customer.isError) return <p className="p-4" role="alert">Could not load customer.</p>;

  return (
    <CustomerForm
      key={customer.data.id}
      title="Edit customer"
      backTo={`/customers/${customerId}`}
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
