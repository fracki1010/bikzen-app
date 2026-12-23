---
type: spec
title: Spec — Caja con detalle, servicio rápido, deudas y anulaciones en el Puesto
description: WHAT and WHY for the Bikzen stories BIKZEN-14, BIKZEN-15 and BIKZEN-16 plus sale cancellation, scoped to what the workshop needs.
tags: [sdd, spec]
timestamp: 2026-12-22T12:00:00Z
topic: sdd
slug: bikzen-caja-puesto-deudas
status: approved
---

# Spec — Caja con detalle, servicio rápido, deudas y anulaciones en el Puesto

> Slug: `bikzen-caja-puesto-deudas` · Status: approved (2026-12-22) · Created: 2026-12-22
> Inherits: [constitution](../constitution.md) · Depends on: [sales-cash-photos](sales-cash-photos.md), [inventory](inventory.md), [customer-registry](customer-registry.md), [service-catalog](service-catalog.md)
> Source stories (Jira project BIKZEN): BIKZEN-14, BIKZEN-15, BIKZEN-16. Reference bugs from the test cycle: BIKZEN-17, BIKZEN-18, BIKZEN-19.

## Supersedes
This spec overrides these non-goals in [sales-cash-photos](sales-cash-photos.md), approved by the owner on 2026-12-22:
- "Edición o anulación de una venta confirmada" is now **in scope**: sales can be cancelled (see Anulación).
- "ventas de servicios (solo insumos se venden en esta etapa)" is now **in scope**: a quick service can be sold from the Puesto.

## Problem & why
En el Puesto hay tres huecos que se notan a diario. No hay forma rápida de cobrar un servicio chico (un cambio de cubierta, una revisión) sin buscar un insumo. Cuando un cliente debe plata por un trabajo o una venta "A cuenta", el Puesto no lo muestra y hay que ir a otra pantalla para cobrarlo. Y la caja abierta solo muestra totales: no se puede saber qué pasó en cada movimiento, quién lo hizo ni por qué se anuló.

## Cost of not building it
Cada servicio chico se cobra por fuera del sistema o se carga como un insumo ficticio, y el stock y la caja quedan mal. Las deudas se cobran tarde o no se cobran. Un error de venta no tiene forma limpia de corregirse: hoy no hay anulación, y la única salida es un ajuste manual sin trazabilidad.

## The cheapest alternative
Usar la caja como hoy y corregir a mano. Descarta el stock mal descontado y la caja mal cuadrada sin dejar rastro. Para las deudas, un cuaderno aparte. Ninguna de las dos alternativas deja un registro que se pueda auditar.

## Goals
- **Caja con detalle (BIKZEN-14):** ver cada movimiento de la caja abierta con hora, tipo, origen, medio de pago, usuario y monto; abrir la venta o el trabajo desde el movimiento; ver el resumen por medio de pago; pedir motivo en retiros, ingresos manuales y anulaciones; y registrar contado contra esperado al cerrar.
- **Servicio rápido en el Puesto (BIKZEN-15):** un botón "Servicio rápido" junto al buscador que agrega al carrito un ítem con descripción y precio, sin bici obligatoria.
- **Deudas en el Puesto (BIKZEN-16):** al elegir un cliente con deuda, mostrar el total que debe; tocarlo abre sus deudas; se elige cuánto cobrar (todo o una parte) y ese monto se agrega al carrito; el cobro salda la deuda (total o parcial) y entra en la caja abierta como cobro de deuda.
- **Anulación:** cancelar una venta de la sesión de caja abierta, con motivo obligatorio.

## Non-goals (this slice)
- Filtros y exportación a PDF o Excel del historial de caja (fuera por decisión del owner, 2026-12-22).
- Equipo, lugares, transferencias entre lugares, stock mínimo y lista de stock bajo (historias KAN, Fint). Excluidas del ciclo de Bikzen.
- Anular ventas de una sesión de caja ya cerrada.
- Descuentos y promociones.
- Facturación electrónica.

## Users & situations
- **Admin / cajero en el Puesto:** cobra servicios chicos, cobra deudas y anula ventas durante el día.
- **Dueño:** revisa la caja abierta para saber qué pasó y por qué, sobre todo cuando un cierre no cuadra.

## The four ASDD questions

### 1. What the user can do
- Elegir "Servicio rápido" junto al buscador, escribir descripción y precio, y agregarlo al carrito. El cobro puede hacerse sin cliente, como "Consumidor final".
- Elegir un cliente con deuda y ver el total que debe. Tocar el total para ver cada deuda (servicios, trabajos de taller y ventas "A cuenta" pendientes) con fecha, descripción, bici si tiene, y monto pendiente.
- Agregar al carrito el total de la deuda o un monto menor, y cobrarlo solo o junto con otros productos. El monto salda primero las deudas más antiguas; el saldo restante queda pendiente.
- Ver cada movimiento de la caja abierta con hora, tipo, origen, medio de pago, usuario y monto, y abrir la venta o el trabajo asociado.
- Ver el resumen por medio de pago de la caja abierta, con cantidad de operaciones y monto de cada uno.
- Registrar un movimiento manual de caja (ingreso o retiro) solo con motivo.
- Anular una venta de la caja abierta, con motivo obligatorio.
- Cerrar la caja contando el efectivo, y ver contado, esperado y la diferencia.

### 2. What result they get
- Un servicio rápido cobrado aparece en la caja abierta como venta con su descripción y medio de pago.
- Una deuda cobrada deja de aparecer en la lista de pendientes del cliente. Si el cobro es parcial, el saldo restante se muestra en la lista y en el total.
- El cobro de deuda aparece en la caja abierta como "Cobros de deuda", con cliente y medio de pago.
- Una venta anulada devuelve su stock y genera un movimiento de anulación en la caja abierta. Si la venta fue en efectivo, el movimiento saca ese dinero de la caja; si fue por otro medio, no toca el efectivo.
- El resumen por medio de pago coincide con la suma de los movimientos de la caja abierta.

Reference for the human to approve before implementation: **not yet provided**. The expected screens (Puesto with the Servicio rápido button, the debt list, the caja timeline) need a sketch or screenshot approved by the owner. Until then, the reference is the text of the three stories.

### 3. What it must respect
- Constitution (v1.0.0): TypeScript strict, Firestore as the source of truth, no secrets in code.
- Existing decisions: stock is discounted when a sale is confirmed ([sales-cash-photos](sales-cash-photos.md)); the open cash session is the only place where movements are recorded; a manual movement already requires a reason (`cashRepository`).
- A cobro de deuda or a servicio rápido must not discount stock again: the stock was already discounted when the service or sale happened.
- Cancelling a sale restores the stock, so the restored quantity must match the quantity that was discounted.

### 4. How it proves it
- Unit tests in Vitest for: the cancellation rule (stock restored, cash moved only for cash sales), partial payment of a debt, and the sum of the movements matching the payment-method summary.
- End-to-end tests in Playwright against the test environment, one per acceptance criterion below. The test product and the test customer must be created in the test data, never reused from production records.
- Before any production run: a read-only check first; no sale or cancellation runs on production without the owner's explicit yes.

## Acceptance criteria

### BIKZEN-14 — caja abierta
1. Cada movimiento de la caja abierta muestra hora, tipo, origen, medio de pago, usuario y monto.
2. Desde un movimiento se abre el detalle de la venta o del trabajo.
3. El resumen por medio de pago coincide con la suma de los movimientos.
4. Un retiro, un ingreso manual o una anulación no se guarda sin motivo.
5. Al cerrar la caja se registran contado y esperado, y la diferencia (sobrante o faltante).

### BIKZEN-15 — servicio rápido
1. Se puede cobrar un servicio rápido con solo descripción y precio.
2. Puede agregarse insumos en cantidades chicas; al cobrar, el stock baja.
3. La bici es opcional. Si se elige una bici, el servicio aparece en su historial.
4. El cobro queda en la caja abierta con descripción y medio de pago.

### BIKZEN-16 — deudas en el Puesto
1. Al elegir un cliente con deuda, el Puesto muestra el total que debe.
2. Al tocar el total se ven sus deudas una por una.
3. El total de la deuda, o un monto menor, se agrega al carrito para cobrarlo, sin descontar stock otra vez.
4. Al cobrar, la deuda queda saldada, o con saldo parcial si se cobró menos, y desaparece de la lista si queda en cero.
5. El cobro aparece en la caja abierta como cobro de deuda, con cliente y medio de pago.

### Anulación
1. Solo se anulan ventas de la sesión de caja abierta.
2. La anulación exige motivo.
3. La anulación devuelve el stock de los insumos vendidos.
4. Si la venta fue en efectivo, la anulación registra un movimiento que saca ese dinero de la caja abierta.

## Out of scope
- Anular ventas de sesiones cerradas.
- Filtros y exportación de la caja.
- Equipo, lugares, transferencias, stock mínimo.
- Descuentos y promociones.

## Assumptions (review-after)
- **A1 (BIKZEN-14, criterio 5):** la diferencia al cerrar se muestra como "sobrante" o "faltante" con el monto, como ya hace el cierre actual. Tomado sin confirmar.
- **A2 (BIKZEN-16):** la lista de deudas incluye servicios de taller, trabajos y ventas "A cuenta" pendientes, como dice la historia. Si hay un tipo de deuda que no existe hoy en el modelo, queda fuera y se registra como bug.
- **A3 (Anulación):** una venta anulada no puede volver a cobrarse; se crea una nueva venta si hace falta. Tomado sin confirmar.
- **A4 (BIKZEN-16, pago parcial por deuda):** los pagos no están ligados a una venta, así que se asignan a las deudas más viejas primero (FIFO). El pendiente de cada deuda se calcula al leer. Tomado el 2026-12-22 para poder mostrar un monto por deuda; confirmado por el dueño el 2026-12-23.

## Amendments
- **2026-12-23, approved by the owner:** BIKZEN-16 charges a debt by amount, oldest debts first, instead of picking one debt. Picking one would require storing which sale each payment belongs to. Changed: the BIKZEN-16 goal, section 1, criterion 3 and A4.

## Open decisions for the owner
- Aprobar este spec (incluye la anulación y el servicio rápido como nuevas en alcance).
- Aportar una referencia visual (boceto o captura) de la pantalla del Puesto y de la caja, o confirmar que el texto de las historias basta.
