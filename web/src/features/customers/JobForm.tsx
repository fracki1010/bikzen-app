import { useState } from "react";
import { apiFetch } from "../../lib/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface ServiceOption {
  id: string;
  name: string;
  active: boolean;
  salePriceCents: number;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

export function JobForm({ bikeId }: { bikeId: string }) {
  const queryClient = useQueryClient();
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => getJson<ServiceOption[]>("/api/services"),
  });

  const [selected, setSelected] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function toggle(serviceId: string) {
    setSelected((current) =>
      current.includes(serviceId) ? current.filter((id) => id !== serviceId) : [...current, serviceId],
    );
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaved(false);
    if (selected.length === 0) return setError("Choose at least one service.");
    if (!DATE_PATTERN.test(date)) return setError("Date must be YYYY-MM-DD.");
    setError(null);

    const response = await apiFetch(`/api/bikes/${bikeId}/jobs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ serviceIds: selected, date, notes: notes.trim() || null }),
    });
    if (!response.ok) return setError("The job could not be saved.");
    setSaved(true);
    setSelected([]);
    await queryClient.invalidateQueries({ queryKey: ["jobs", bikeId] });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">Services</legend>
        {(services.data ?? [])
          .filter((service) => service.active)
          .map((service) => (
            <label key={service.id} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={selected.includes(service.id)} onChange={() => toggle(service.id)} />
              {service.name}
            </label>
          ))}
      </fieldset>

      <label className="flex flex-col gap-1">
        Date
        <input className="min-h-11 rounded border px-2" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>

      <label className="flex flex-col gap-1">
        Notes
        <textarea className="rounded border px-2" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {saved && <p className="text-sm text-green-700">Job saved.</p>}

      <button type="submit" className="min-h-11 rounded bg-neutral-900 px-4 text-white">
        Save job
      </button>
    </form>
  );
}
