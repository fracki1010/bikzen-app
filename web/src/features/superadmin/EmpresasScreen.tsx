import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiJson, ApiRequestError } from "../../lib/api";
import { LoadingState } from "../../components/LoadingState";

export interface TenantSummary {
  id: string;
  name: string;
  adminName: string;
  adminEmail: string;
  active: boolean;
  createdAt: string;
}

interface CreatedTenant {
  id: string;
  passwordSetupLink: string;
}

const FIELD =
  "h-12 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-body-lg text-on-surface placeholder:text-outline/70 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60";

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Draft {
  name: string;
  slug: string;
  adminName: string;
  adminEmail: string;
}

const EMPTY: Draft = { name: "", slug: "", adminName: "", adminEmail: "" };

// PATCH answers 204 with no body, so apiJson cannot be used: check the status here.
async function patchTenant(id: string, body: Record<string, unknown>): Promise<void> {
  const response = await apiFetch(`/api/superadmin/tenants/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
    throw new ApiRequestError(response.status, error?.code ?? "UNKNOWN", error?.message ?? "No se pudo guardar la empresa.");
  }
}

// Platform screen for superadmin only. The backend enforces it; this screen just renders it.
export function EmpresasScreen() {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TenantSummary | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ name: string; link: string } | null>(null);

  const tenants = useQuery({
    queryKey: ["tenants"],
    queryFn: () => apiJson<TenantSummary[]>("/api/superadmin/tenants"),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tenants"] });

  const create = useMutation({
    mutationFn: (body: Draft) =>
      apiJson<CreatedTenant>("/api/superadmin/tenants", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async (result, body) => {
      await refresh();
      setCreated({ name: body.name, link: result.passwordSetupLink });
      closeForm();
    },
    onError: (err) => {
      setServerError(err instanceof ApiRequestError ? err.message : "No se pudo crear la empresa.");
    },
  });

  const edit = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => patchTenant(id, body),
    onSuccess: async () => {
      await refresh();
      closeForm();
    },
    onError: (err) => {
      setServerError(err instanceof ApiRequestError ? err.message : "No se pudo guardar la empresa.");
    },
  });

  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => patchTenant(id, { active }),
    onSuccess: refresh,
  });

  function closeForm() {
    setCreating(false);
    setEditing(null);
    setDraft(EMPTY);
    setErrors({});
    setServerError(null);
  }

  function startEdit(tenant: TenantSummary) {
    setCreated(null);
    setCreating(false);
    setEditing(tenant);
    setDraft({ name: tenant.name, slug: tenant.id, adminName: tenant.adminName, adminEmail: tenant.adminEmail });
    setErrors({});
    setServerError(null);
  }

  function startCreate() {
    setEditing(null);
    setDraft(EMPTY);
    setErrors({});
    setServerError(null);
    setCreated(null);
    setCreating((open) => !open);
  }

  function toggleActive(tenant: TenantSummary) {
    if (tenant.active && !window.confirm(`¿Desactivar ${tenant.name}? Su tienda deja de funcionar hasta que la reactives.`)) return;
    toggle.mutate({ id: tenant.id, active: !tenant.active });
  }

  function update(field: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const next: Partial<Record<keyof Draft, string>> = {
      name: draft.name.trim() === "" ? "Ingresá el nombre de la empresa." : undefined,
      slug: editing || SLUG.test(draft.slug) ? undefined : "Usá 3 a 40 letras minúsculas, números o guiones.",
      adminName: draft.adminName.trim() === "" ? "Ingresá el nombre del administrador." : undefined,
      adminEmail: editing || EMAIL.test(draft.adminEmail.trim()) ? undefined : "Ingresá un email válido.",
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setServerError(null);

    if (editing) {
      edit.mutate({
        id: editing.id,
        body: { name: draft.name.trim(), adminName: draft.adminName.trim() },
      });
      return;
    }
    create.mutate({
      name: draft.name.trim(),
      slug: draft.slug,
      adminName: draft.adminName.trim(),
      adminEmail: draft.adminEmail.trim(),
    });
  }

  const formOpen = creating || editing !== null || tenants.data?.length === 0;
  const saving = create.isPending || edit.isPending;

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="flex items-center justify-between gap-3 lg:col-span-2">
        <h1 className="text-headline-lg text-on-surface">Empresas</h1>
        <button
          type="button"
          onClick={startCreate}
          className="min-h-11 rounded-lg bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-95 lg:hidden"
        >
          {creating ? "Cerrar" : "Nueva empresa"}
        </button>
      </div>

      {created && (
        <section
          role="status"
          aria-label="Empresa creada"
          className="flex flex-col gap-3 rounded-xl bg-primary-container/40 p-5 shadow-card lg:col-span-2"
        >
          <p className="text-body-lg text-on-surface">
            <span className="font-semibold">{created.name}</span> quedó creada. Copiá este link y enviáselo a su administrador
            para que defina su contraseña. No se vuelve a mostrar.
          </p>
          <input readOnly value={created.link} aria-label="Link para definir la contraseña" className={FIELD} onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            onClick={() => setCreated(null)}
            className="min-h-11 self-start rounded-lg px-3 text-label-lg text-on-surface-variant hover:bg-surface-container"
          >
            Listo
          </button>
        </section>
      )}

      <form
        onSubmit={onSubmit}
        noValidate
        aria-label={editing ? "Editar empresa" : "Nueva empresa"}
        className={`${formOpen ? "flex" : "hidden"} order-first flex-col gap-5 rounded-xl bg-surface-container-lowest p-5 shadow-card lg:order-none lg:flex`}
      >
        <h2 className="text-headline-sm text-on-surface">{editing ? "Editar empresa" : "Nueva empresa"}</h2>
        <Field id="empresa-nombre" label="Nombre de la empresa" value={draft.name} error={errors.name} onChange={(v) => update("name", v)} />
        <Field
          id="empresa-slug"
          label="Identificador"
          hint={editing ? "No se puede cambiar: es la clave de todos los datos de la empresa." : "Letras minúsculas, números y guiones. Es único y no se puede cambiar."}
          placeholder="taller-central"
          value={draft.slug}
          error={errors.slug}
          disabled={editing !== null}
          onChange={(v) => update("slug", v.toLowerCase())}
        />
        <Field id="admin-nombre" label="Nombre del administrador" value={draft.adminName} error={errors.adminName} onChange={(v) => update("adminName", v)} />
        <Field
          id="admin-email"
          label="Email del administrador"
          type="email"
          hint={editing ? "Es el login del administrador, no se cambia desde aquí." : undefined}
          value={draft.adminEmail}
          error={errors.adminEmail}
          disabled={editing !== null}
          onChange={(v) => update("adminEmail", v)}
        />
        {!editing && (
          <p className="text-body-sm text-on-surface-variant">
            Al crear la empresa se genera un link para que el administrador defina su contraseña.
          </p>
        )}
        {serverError && (
          <p role="alert" className="text-body-sm text-error">
            {serverError}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={closeForm}
            className="min-h-11 rounded-lg px-4 text-label-lg text-on-surface-variant hover:bg-surface-container"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 rounded-lg bg-primary-container px-4 text-label-lg font-semibold text-on-primary-container transition-transform duration-150 active:scale-95 disabled:opacity-60"
          >
            {saving ? "Guardando..." : editing ? "Guardar cambios" : "Crear empresa"}
          </button>
        </div>
      </form>

      <section aria-label="Lista de empresas" className="flex flex-col gap-2.5">
        {tenants.isPending && <LoadingState />}
        {tenants.isError && (
          <p role="alert" className="text-body-sm text-error">
            No se pudieron cargar las empresas.
          </p>
        )}
        {tenants.data && tenants.data.length === 0 && (
          <p className="text-body-md text-on-surface-variant">Todavía no hay empresas registradas.</p>
        )}
        {tenants.data?.map((tenant) => (
          <article
            key={tenant.id}
            className="flex flex-col gap-2 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3.5"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-body-lg font-semibold text-on-surface">{tenant.name}</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-label-md ${
                  tenant.active ? "bg-primary-container text-on-primary-container" : "bg-surface-container-high text-on-surface-variant"
                }`}
              >
                {tenant.active ? "Activa" : "Inactiva"}
              </span>
            </div>
            <p className="font-mono text-body-sm text-on-surface-variant">{tenant.id}</p>
            <p className="text-body-sm text-on-surface-variant">Admin: {tenant.adminEmail}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => startEdit(tenant)}
                className="min-h-11 rounded-lg px-3 text-label-lg text-primary hover:bg-surface-container"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => toggleActive(tenant)}
                disabled={toggle.isPending}
                className="min-h-11 rounded-lg px-3 text-label-lg text-on-surface-variant hover:bg-surface-container disabled:opacity-60"
              >
                {tenant.active ? "Desactivar" : "Reactivar"}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  error,
  onChange,
  hint,
  placeholder,
  type = "text",
  disabled = false,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  hint?: string;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label-lg text-on-surface">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`${FIELD} ${error ? "border-error focus:border-error focus:ring-error/20" : ""}`}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="text-body-sm text-on-surface-variant">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
