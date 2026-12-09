---
type: plan
title: Plan — Catálogo de servicios
description: The structure-level implementation plan for the service catalog — contracts, shapes, flows and the Firestore data model.
tags: [sdd, plan]
timestamp: 2026-12-09T13:00:00Z
topic: sdd
slug: service-catalog
status: approved
---

# Plan — Catálogo de servicios

> Spec: [../specs/service-catalog.md](../specs/service-catalog.md) · Constitution: [../constitution.md](../constitution.md) · Status: approved
> Last updated: 2026-12-09 · Approved by the owner, including the minimal supply registration (name, unit, unit cost).

## 0. Global Constraints

- **Stack:** TypeScript strict en frontend y backend. Frontend: React + Tailwind CSS, con TanStack Query para datos del servidor y Zustand solo para estado de interfaz (constitution §1, v1.1.0). Node.js + Express como backend, desplegado como función de Firebase. Cloud Firestore como base de datos. Firebase Authentication. Firebase Hosting.
- **Multi-tenant:** todo documento de un taller vive bajo `tenants/{tenantId}`. El `tenantId` sale solo de los custom claims del token autenticado, nunca de un parámetro del cliente.
- **Roles:** claims `role` con valores `admin` o `staff`. Un `staff` no lee ni escribe documentos de costos.
- **Dinero:** todo monto es entero en unidades menores (centavos). Nunca punto flotante.
- **Cantidades de receta:** enteras, en la unidad propia del insumo (`unit` o `cm`).
- **Escritura:** los clientes no escriben en las colecciones del catálogo. Toda escritura pasa por el backend, que valida rol, datos y recalcula costos.
- **Margen:** porcentaje entero (`10` significa 10 %).
- **Errores de la API:** sobre `{ code, message }` en todas las respuestas de error.

## 1. Context & constraints

- Aceptación que define el diseño: spec §Acceptance 1 a 8. En particular, el costo de un servicio ya registrado no cambia (spec §What it must respect).
- Bloqueo de stock insuficiente: fuera de este ciclo, pero el modelo debe permitirlo sin rediseño (spec §Behaviour, error paths).
- Constitution en juego: aislamiento entre talleres (§5), capas rutas → servicios → repositorios (§3), Definition of Done (§DoD).
- Fuera de alcance que el diseño no debe colar: registro de servicios realizados, movimientos de stock, clientes y bicicletas, Cloudinary.

## 2. Architecture

```text
[ PWA React ] --Firebase Auth token--> [ Express API (Cloud Function) ] --> [ Firestore ]
      |                                         |
      +------ lectura directa (reglas) ---------+--> [ Firestore ]
```

- **PWA React** (internal) — pantallas de catálogo; lee servicios directo de Firestore según reglas; escribe solo a través de la API.
- **Express API** (internal) — valida rol y datos, calcula costos y precios, escribe en Firestore.
- **Cloud Firestore** (external al código, interna al sistema) — fuente de verdad; las reglas de seguridad son la segunda barrera.
- **Shared domain** (internal) — funciones puras de cálculo de costo, precio y ganancia. La usan el backend y los tests.

**Top architectural decision:** la separación de datos por rol va en documentos distintos, no en campos. Las reglas de Firestore protegen documentos completos; si el costo viviera dentro del documento de servicio que lee el empleado, la regla no podría ocultarlo. Se elige una colección de costos legible solo por administradores (spec §What it must respect, rol empleado). Alternativa descartada: ocultar campos en la app. Un cliente modificado la saltaría.

## 3. Interfaces & contracts

```text
POST   /api/supplies                 (admin) body {name, unit: "unit"|"cm", unitCostCents} -> Supply | VALIDATION | FORBIDDEN
PATCH  /api/supplies/{id}            (admin) body {name?, unitCostCents?} -> Supply | NOT_FOUND | FORBIDDEN | VALIDATION
  - invariant: cambiar unitCostCents recalcula costCents y salePriceCents de cada servicio que usa el insumo, en la misma transacción.

POST   /api/services                 (admin) body {name, laborCents, marginPercent?, recipe[]} -> Service | VALIDATION | FORBIDDEN
PATCH  /api/services/{id}            (admin) body {name?, laborCents?, marginPercent?, priceOverrideCents?, recipe?, active?} -> Service | NOT_FOUND | FORBIDDEN | VALIDATION
  - precondition: cada insumo de recipe existe en el taller, aparece una sola vez, tiene cantidad > 0 en su unidad.
  - invariant: marginPercent por defecto 10 si no se envía.
  - invariant: si priceOverrideCents está presente, salePriceCents = priceOverrideCents; si no, salePriceCents = costCents + costCents * marginPercent / 100, redondeado al entero más cercano.
  - postcondition: costCents = laborCents + sum(unitCostCents del insumo * quantity de la receta).

GET    /api/services                 (staff y admin) -> Service[] (solo campos de venta) 
GET    /api/services/{id}/costing    (admin) -> Costing | FORBIDDEN | NOT_FOUND
```

Ganancia: `profitCents = salePriceCents - costCents`. Se expone solo en `costing`.

## 4. Data model & flow

**Entidades**

- **Tenant** (`tenants/{tenantId}`) — nombre del taller.
- **Supply** (`tenants/{tenantId}/supplies/{supplyId}`) — `name`, `unit` (`unit` | `cm`), `unitCostCents`, `stockQuantity` (reservado; el stock no se gestiona en este ciclo). Solo admin.
- **Service** (`tenants/{tenantId}/services/{serviceId}`) — `name`, `active`, `salePriceCents`, `updatedAt`. Lectura para admin y staff. Solo campos de venta.
- **ServiceCosting** (`tenants/{tenantId}/serviceCosting/{serviceId}`) — `laborCents`, `marginPercent`, `priceOverrideCents` | null, `recipe[]` (`{supplyId, quantity}`), `costCents`, `profitCents`. Lectura solo admin.
- **User** (`users/{uid}`) — perfil del personal con `tenantId` y `role`; espejo de los custom claims para la interfaz.

El `serviceId` es el mismo en `services` y en `serviceCosting`, para que la pareja se reconozca sin consulta extra.

**Flujo principal** (spec §Main path: admin crea un servicio)

1. La PWA envía el servicio a la API con el token del admin →
2. La API verifica el claim `role` = `admin` y valida la receta contra `supplies` del mismo taller →
3. El dominio compartido calcula costo, precio y ganancia →
4. La API escribe `serviceCosting` y `services` en una transacción → devuelve el servicio.

**Flujo de cambio de costo de insumo**

1. La API actualiza `supplies/{id}` → 2. busca los `serviceCosting` que usan ese insumo → 3. recalcula cada uno y actualiza `services` y `serviceCosting` en la misma transacción. Los servicios ya registrados en el futuro conservan su snapshot (spec §What it must respect).

**Reglas de Firestore (resumen)**

- `supplies`, `serviceCosting`: lectura solo si `role == admin` y `tenantId` del token coincide con el del documento. Escritura: ninguna desde el cliente.
- `services`: lectura si `tenantId` coincide. Escritura: ninguna desde el cliente.

**Consistencia:** costo, precio y ganancia de un servicio se escriben juntos. Un cambio de insumo se propaga a todos sus servicios en una sola transacción; si el taller tiene muchos servicios, esa transacción debe dividirse (ver riesgos).

**Migración:** ninguna. Es el primer modelo de datos del proyecto.

## 5. Testing strategy

| Acceptance criterion (spec) | Level | Asserts | Fakes / mocks |
| --- | --- | --- | --- |
| §Acceptance 1 (costo 40) y 2 (precio 56, ganancia 16) | unit | Función pura de cálculo con valores fijos | Nada |
| §Acceptance 3 (cambio de insumo recalcula) | integration | Tras `PATCH supplies`, `services` y `serviceCosting` quedan con el costo nuevo | Firestore emulator |
| §Acceptance 4 (costo registrado no cambia) | integration | Snapshot del registro queda intacto tras cambio de insumo | Firestore emulator |
| §Acceptance 5 (cantidad inválida se rechaza) | contract | `PATCH/POST services` responde `VALIDATION` | Emulator |
| §Acceptance 6 (aislamiento entre talleres) | contract | Token del taller A recibe `NOT_FOUND` o `FORBIDDEN` sobre datos del taller B | Emulator con dos tenants |
| §Acceptance 7 (empleado sin costos) | contract + reglas | Lectura de `serviceCosting` y `supplies` con token `staff` es denegada | Emulator de reglas |
| §Acceptance 8 (servicio desactivado oculto) | contract | `GET /api/services` para staff no lista inactivos | Emulator |

- Lo que debe ser una dependencia real (no mock): Firestore emulator. Un mock de Firestore no prueba las reglas de seguridad, que es lo que este diseño confía.
- El e2e queda fuera de este ciclo. Se agrega cuando existan las pantallas.
- Los tests de reglas y de aislamiento son parte de la Definition of Done (constitution §DoD 2 y 3).

## 6. Sequencing & dependencies

0. Base del proyecto (T000) — depende de: ninguno — serial, primera. Después corre `sdd-init` con el manifiesto ya existente.
1. Dominio compartido: funciones de costo, precio y ganancia con tests unitarios — depende de: #0 — parallelizable.
2. Modelo de datos y reglas de Firestore con tests de reglas — depende de: ninguno — parallelizable con #1.
3. Repositorios de supplies, services y serviceCosting — depende de: #2 — serial.
4. Servicios de aplicación y endpoints de supplies y services, incluido recálculo en transacción — depende de: #1, #3 — serial.
5. Tests de contrato y de aislamiento entre talleres — depende de: #4 — serial.
6. Pantallas de la PWA: lista de servicios para staff y admin, formulario de servicio y de insumo para admin — depende de: #4 — parallelizable con #5.
7. Configuración de despliegue en Firebase Hosting y la función de la API — depende de: #4 — serial.

Candidatos a paralelo: #1 y #2. Orden estricto: #3 antes de #4, porque el recálculo depende del modelo guardado.

## 7. Risks & open decisions

**Riesgos** (los más probables o de mayor impacto primero)

| Risk | Trigger | Impact | Mitigation / spike to retire it |
| --- | --- | --- | --- |
| Alcance: el catálogo necesita un alta mínima de insumos, que la spec no define | Crear el primer servicio sin insumos cargados | Bloquea la feature | Incluir alta y edición de insumos (nombre, unidad, costo) como parte de la feature. Confirmar con el dueño. |
| Límite de transacciones de Firestore al recalcular muchos servicios | Un insumo usado en cientos de servicios | Falla el cambio de costo | Recalcular por lotes con reintento; el taller típico tiene decenas de servicios. Spike si crece. |
| Claims de rol tardan en actualizarse en el token | Admin cambia el rol de alguien | Acceso indebido o denegado hasta renovar token | Forzar renovación del token al cambiar rol; documentar en la PWA. |
| Desincronización entre `services` y `serviceCosting` | Escritura parcial | Precio de venta incorrecto | Escribir ambos en una transacción; test de integración de atomicidad. |
| Moneda y decimales | Mostrar montos en la interfaz | Montos mal formateados | Guardar en centavos; formateo solo en la interfaz. Falta confirmar la moneda. |

**Decisiones abiertas**

- **Moneda y formato de montos** — se cierra al confirmar la moneda del taller.
- **Alta de personal (staff)** — cómo el admin invita a un empleado y le asigna el rol. Cierra cuando se especifique la gestión de usuarios; por ahora se asigna el claim manualmente.
- **Precio de venta almacenado vs. calculado** — esta versión guarda `salePriceCents` en `services` para que el empleado lo lea sin pasar por la API. Se revisa si el recálculo masivo resulta costoso.

## Tasks

<!-- generated by tasks on 2026-12-09; IDs are stable, do not renumber -->

Trazabilidad: AC1–AC9 son los criterios de la especificación. AC9 (alta de insumos) fue aprobado por el dueño y ya figura en la especificación.

| ID | [P] | Task | Done-check | Depends-on | Trace | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| T000 |  | Create project base: workspaces `shared`, `functions` and `web` (React + TypeScript + Tailwind + Zustand + TanStack Query), strict tsconfig, test runners, Firebase config | `npm install` sin errores; `npm run typecheck` sale con 0 en los tres workspaces | — | base de AC1–AC9 | 1 |
| T001 | [P] | Write failing test for cost, price and profit calculation | `npm test -w shared -- costing` falla: módulo `costing` no existe | — | AC1, AC2 | 1 |
| T002 |  | Implement cost, price and profit pure functions | T001 en verde; cubre costo 40, precio 56, ganancia 16 | T001 | AC1, AC2 | 1 |
| T003 | [P] | Write failing Firestore rules tests for tenant isolation and staff access | `npm run test:rules` falla: reglas no definidas | — | AC6, AC7 | 1 |
| T004 |  | Implement Firestore rules for supplies, services and serviceCosting | T003 en verde; `staff` denegado en `serviceCosting` y `supplies` | T003 | AC6, AC7 | 1 |
| T005 |  | Write failing integration test for repositories and transactional writes | `npm run test:integration` falla: repositorios no existen | T004 | AC3, AC4 | 1 |
| T006 |  | Implement supplies, services and serviceCosting repositories | T005 en verde | T005 | AC3, AC4 | 1 |
| T007 |  | Write failing contract tests for service endpoints (validation, forbidden, inactive hidden) | `npm run test:contract` falla: ruta `/api/services` responde 404 | T002, T006 | AC5, AC6, AC7, AC8 | 1 |
| T008 |  | Implement service endpoints with validation and single-transaction writes | T007 en verde | T007 | AC5, AC6, AC7, AC8 | 1 |
| T009 | [P] | Write failing contract tests for supply endpoints (create, edit, validation, forbidden) | `npm run test:contract -- supplies` falla: ruta `/api/supplies` responde 404 | T006 | AC9 | 1 |
| T010 |  | Implement supply endpoints | T009 en verde | T009 | AC9 | 1 |
| T011 |  | Write failing integration test: supply cost change recalculates services; registered snapshot unchanged | `npm run test:integration -- recalc` falla | T008, T010 | AC3, AC4 | 1 |
| T012 |  | Implement recalculation in one transaction, with batching for many services | T011 en verde | T011 | AC3, AC4 | 1 |
| T013 | [P] | Write failing UI tests: staff list shows only name and price; admin sees cost and profit | `npm run test:ui -- catalog` falla: pantalla no existe | T008 | AC1, AC2, AC7, AC8 | 1 |
| T014 |  | Implement catalog list screen for staff and admin, reading data with TanStack Query | T013 en verde | T013 | AC7, AC8 | 1 |
| T015 | [P] | Write failing UI tests: admin service form and supply form | `npm run test:ui -- forms` falla | T010, T008 | AC1, AC2, AC9 | 1 |
| T016 |  | Implement admin service and supply forms | T015 en verde | T015 | AC1, AC2, AC9 | 1 |
| T017 |  | Configure Firebase Hosting rewrite to the API function and emulator run script | `firebase emulators:exec --only firestore,functions "npm run test:integration"` sale con 0 | T012 | AC6 | 1 |
| T018 |  | All done-checks pass and verify green | Cada fila arriba verificada; `scripts/verify.sh` sale con 0 | all | AC1–AC8, AC9 | — |

**Interfaces de referencia** (para trabajadores aislados)

**T002 — Interfaces**
- Produces: `costCents(laborCents: int, lines: {unitCostCents: int, quantity: int}[]) -> int`; `salePriceCents(costCents: int, marginPercent: int, overrideCents: int | null) -> int`; `profitCents(salePriceCents: int, costCents: int) -> int`.
- Invariant: `salePriceCents` redondea al entero más cercano; `marginPercent` por defecto 10.

**T008 — Interfaces**
- Consumes: `costCents`, `salePriceCents` (de T002); repositorios de T006.
- Produces: `POST /api/services`, `PATCH /api/services/{id}` → `Service` | `{code, message}` con `code` en `VALIDATION | FORBIDDEN | NOT_FOUND`; `GET /api/services` → solo `{id, name, active, salePriceCents}`; `GET /api/services/{id}/costing` (admin).

**T012 — Interfaces**
- Consumes: `PATCH /api/supplies/{id}` (T010); `serviceCosting` (T006).
- Produces: recálculo que actualiza `services` y `serviceCosting` en la misma transacción por lote; no toca `serviceCosting` de registros futuros con snapshot.

**Review Workload Forecast**

| Dimension | Forecast | Why |
| --- | --- | --- |
| Estimated changed lines | 350–500 | 18 tareas, pruebas y pantallas |
| Files / areas | ~6 áreas: shared, reglas, repositorios, API, UI, despliegue | — |
| Risk | máximo tier 1; 0 tareas tier 2 | `rsc risk` sobre rutas previstas. Las reglas de Firestore dan tier 1; el riesgo real se recalcula sobre el diff |
| Suggested delivery | ask-on-risk | Supera el presupuesto de 400 líneas: se pregunta si dividir |

**Bloqueo antes de implementar:** no existe `02-DOCS/wiki/sdd/config.yaml`. Los comandos `npm run test:*` son los previstos; `sdd-init` los confirma una vez que T000 crea el manifiesto.
