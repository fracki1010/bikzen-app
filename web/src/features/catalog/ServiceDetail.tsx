import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { apiFetch } from "../../lib/api";
import { LoadingState } from "../../components/LoadingState";
import { BackHeader } from "../../components/BackHeader";
import { formatMoney } from "./money";
import type { Role } from "./CatalogScreen";

interface ServiceDetailData {
  id: string;
  name: string;
  description?: string | null;
  salePriceCents: number;
  active: boolean;
  costCents?: number | null;
  profitCents?: number | null;
  marginPercent?: number | null;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
  return (await response.json()) as T;
}

// The API only sends cost fields to admins, so staff never render them.
export function ServiceDetail({ role }: { role: Role }) {
  const { serviceId = "" } = useParams();

  const service = useQuery({
    queryKey: ["service", serviceId],
    queryFn: () => getJson<ServiceDetailData>(`/api/services/${serviceId}`),
  });

  return (
    <>
      <BackHeader to="/catalog" label="Catálogo" />

      {service.isPending && (
        <div className="px-4 pt-4">
          <LoadingState rows={2} />
        </div>
      )}
      {service.isError && (
        <p className="p-4 text-error" role="alert">
          No se pudo cargar el servicio.
        </p>
      )}

      {service.isSuccess && <ServiceBody service={service.data} role={role} />}
    </>
  );
}

function ServiceBody({ service, role }: { service: ServiceDetailData; role: Role }) {
  const { name, description, salePriceCents, costCents, profitCents, marginPercent } = service;
  const showCosting = role === "admin" && costCents != null && profitCents != null && marginPercent != null;

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-6 lg:max-w-3xl">
      <h1 className="text-headline-lg font-semibold tracking-tight text-on-surface">{name}</h1>

      {description && (
        <section className="flex flex-col gap-1.5 rounded-xl bg-surface-container-lowest p-5 shadow-card">
          <h2 className="text-label-lg text-on-surface-variant">Descripción para el cliente</h2>
          <p className="whitespace-pre-line text-body-md text-on-surface">{description}</p>
        </section>
      )}

      <section className="flex items-center justify-between rounded-xl lg:justify-start lg:gap-6 bg-surface-container-lowest p-5 shadow-card">
        <span className="text-body-lg text-on-surface-variant">Precio de venta</span>
        <span className="text-headline-sm font-semibold text-on-surface">{formatMoney(salePriceCents)}</span>
      </section>

      {role === "admin" && (
        <Link
          to={`/services/${service.id}/edit`}
          className="flex min-h-11 items-center justify-center rounded-xl border border-primary text-label-lg lg:self-start lg:px-6 font-semibold text-primary transition-transform active:scale-[0.99]"
        >
          Editar servicio
        </Link>
      )}

      {showCosting && (
        <dl className="flex flex-col gap-3 rounded-xl lg:grid lg:grid-cols-3 lg:*:flex-col lg:*:items-start lg:*:gap-1 border border-outline-variant/40 bg-surface-container-lowest p-5 text-body-md">
          <div className="flex items-center justify-between">
            <dt className="text-on-surface-variant">Costo</dt>
            <dd className="font-medium text-on-surface">{formatMoney(costCents)}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-on-surface-variant">Ganancia</dt>
            <dd className="font-medium text-on-surface">{formatMoney(profitCents)}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-on-surface-variant">Margen</dt>
            <dd className="font-medium text-on-surface">{marginPercent}%</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
