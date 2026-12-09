---
type: spec
title: Spec — Catálogo de servicios
description: WHAT and WHY for the service catalog — services with a fixed supply recipe, fixed labor price, cost snapshot and percentage margin.
tags: [sdd, spec]
timestamp: 2026-12-09T12:00:00Z
topic: sdd
slug: service-catalog
status: planned
---

# Spec — Catálogo de servicios

> Slug: `service-catalog` · Status: draft · Created: 2026-12-09
> Inherits: [constitution](../constitution.md)

## Problem & why
El taller cobra cada servicio (cambio de frenos, ajuste de cambios, etc.) con un precio que depende de lo que gasta en insumos y de la mano de obra. Hoy esa cuenta no queda registrada en un lugar donde el administrador vea cuánto le cuesta cada trabajo y cuánto gana con él. Sin esa cuenta, el precio se fija por costumbre y la ganancia real no se conoce.

## Cost of not building it
Sin catálogo, el costo de cada servicio sigue en la cabeza del dueño o del personal. Los precios se ajustan a ojo cuando suben los insumos, y el administrador no puede saber qué servicios dejan ganancia. *Pregunta abierta:* cuánto dinero o cuántos clientes se pierden hoy por precios mal calculados. Ese dato lo tiene el dueño, no este documento.

## The cheapest alternative
Una planilla con precios y costos por servicio, mantenida a mano. Resuelve el cálculo, pero no descuenta el stock al hacer un trabajo, no bloquea un servicio cuando falta un insumo y no conserva el costo histórico cuando cambian los precios. Por eso no alcanza: el stock y el costo quedan desalineados con lo que realmente se hizo. *Suposición tomada:* el taller hoy no usa un sistema para esto. *Base:* la conversación de definición con el dueño. *Riesgo:* si ya usan una planilla, la migración de datos entra en otro alcance.

## Goals
- El administrador define cada servicio con su nombre, su mano de obra (precio fijo) y su receta de insumos (cantidad fija de cada insumo).
- El costo de un servicio se calcula solo a partir de su mano de obra y de su receta, con el costo actual de cada insumo.
- El precio al cliente se calcula sumando al costo un porcentaje de margen, y puede sobreescribirse en un servicio puntual.
- El administrador ve el costo, el precio y la ganancia de cada servicio. El empleado no los ve.

## Non-goals / out of scope
- Registrar un servicio realizado (eso es una feature posterior que consume este catálogo).
- Gestionar el stock de insumos: alta de compras, ajustes de inventario e historial de movimientos.
- Registro de clientes y bicicletas.
- Mano de obra por horas o tarifa por hora. Por ahora es precio fijo.
- Descuentos, promociones, facturación e impuestos.
- Márgenes distintos por insumo, por cliente o por temporada.
- Migración de datos de planillas existentes.

## Users & context
- **Administrador** del taller (dueño o responsable): crea y edita servicios, ve costos y ganancias.
- **Empleado** del taller: consulta servicios y sus precios de venta, sin ver costos ni ganancias. No edita el catálogo. *Suposición tomada:* el empleado no edita precios. *Base:* definición de roles con el dueño. *Riesgo:* si el empleado debe poder cambiar precios, el rol cambia.
- Ambos trabajan desde el celular, dentro de la sesión de su taller.

## What the user can do
- El administrador puede crear, editar y desactivar un servicio de su taller. Desactivar lo oculta del catálogo activo sin borrar su historial.
- El administrador puede dar de alta un insumo con nombre, unidad (unidades o centímetros) y costo por unidad, y editar esos datos. Este alta es solo para armar recetas; no registra compras ni stock.
- El administrador puede definir la receta de insumos de un servicio: agregar, quitar y cambiar la cantidad de cada insumo.
- El administrador puede fijar el porcentaje de margen de un servicio, o sobreescribir su precio final.
- El empleado puede ver la lista de servicios activos con su precio de venta.
- Nadie puede ver ni modificar servicios de otro taller.

## What result they get
- Al abrir un servicio, el administrador ve: mano de obra, costo de cada insumo de la receta, costo total, porcentaje de margen, precio de venta y ganancia por trabajo.
- El empleado, al abrir un servicio, ve solo nombre y precio de venta.
- *Referencia aprobada:* pendiente. Antes de planificar la pantalla, el dueño aprueba un boceto de la vista del administrador y de la del empleado.

## What it must respect
- Los servicios de un taller nunca son visibles para otro taller.
- El costo de un servicio ya registrado en el pasado no cambia cuando cambia el precio de un insumo o la mano de obra. Un servicio que se registre más adelante usará el costo vigente en ese momento. *Esto se aplica cuando exista el registro de servicios, pero el catálogo debe guardar el costo que corresponda al momento en que se calcula.*
- El empleado no accede a costos, precios de compra ni ganancias, ni en la interfaz ni en los datos que recibe.

## How it proves it
- Una prueba automatizada de cálculo: dado un conjunto fijo de insumos con costos conocidos, la mano de obra y el margen, el costo, el precio y la ganancia coinciden con el valor esperado.
- Una prueba de aislamiento entre talleres: el taller A no puede leer ni modificar un servicio del taller B.
- Una prueba de rol: el empleado no obtiene costos ni ganancias en ninguna consulta del catálogo.
- Evidencia que queda: el resultado de esas pruebas en el repositorio, registrado en el reporte de verificación.

## Behaviour
- Main path: el administrador crea un servicio con nombre, mano de obra, receta de insumos y margen. El sistema muestra costo, precio y ganancia. Un servicio nuevo arranca con un margen de 10 % (decidido por el dueño), que el administrador puede cambiar en ese servicio.
- Edge cases:
  - Servicio sin insumos (solo mano de obra): el costo es la mano de obra.
  - Insumo que aparece dos veces en la misma receta: se rechaza la carga y se pide unificarlo.
  - Cantidad cero o negativa de un insumo: se rechaza.
- Cada insumo tiene una sola unidad de medida: unidades (pastillas) o centímetros (cable). La receta usa siempre esa unidad. El costo de un insumo se fija por esa unidad (precio por pastilla, precio por centímetro). *Decidido por el dueño.*
- Cantidad de un insumo en una unidad distinta a la suya: se rechaza.
  - Margen cero: el precio de venta es igual al costo.
  - Servicio desactivado: no aparece para el empleado ni en las selecciones activas, pero conserva su historial.
- Error paths:
  - Insumo borrado o inactivo dentro de una receta: el servicio no puede activarse hasta reemplazar ese insumo.
  - Error al guardar: el administrador ve un mensaje claro y no pierde lo que escribió.
  - Un empleado intenta abrir un costo o una ganancia: no se muestran, y la respuesta no revela que existen.

## Acceptance criteria
- Given un administrador con un servicio de mano de obra 15 y una receta con insumos de costo total 25, When abre el servicio, Then ve costo 40.
- Given el mismo servicio con margen 40 %, When abre el servicio, Then ve precio de venta 56 y ganancia 16.
- Given un servicio activo, When el administrador cambia el costo de un insumo de su receta, Then el costo del servicio se recalcula con el nuevo valor.
- Given un servicio registrado con un costo, When cambia después el costo de un insumo, Then el costo guardado de ese registro no cambia.
- Given un servicio con un insumo sin cantidad, When se guarda, Then el sistema rechaza el cambio.
- Given un administrador del taller A, When pide un servicio del taller B, Then no obtiene datos.
- Given un empleado, When consulta un servicio, Then no recibe costo, costo de insumo ni ganancia.
- Given un servicio desactivado, When el empleado lista los servicios, Then no aparece.
- Given un administrador, When crea un insumo con nombre, unidad "cm" y costo por unidad, Then el insumo queda disponible para armar recetas en centímetros.
- Given un administrador, When crea un insumo con una unidad distinta de unidades o centímetros, Then el sistema rechaza el alta.
- Given un empleado, When intenta crear o editar un insumo, Then la acción se rechaza.

## Points to clarify
- **suposición tomada** — El taller no usa un sistema previo para costos. *Base:* definición con el dueño. *Riesgo:* si hay una planilla, hay que migrar datos.
- **suposición tomada** — El empleado no edita precios ni servicios. *Base:* roles definidos con el dueño. *Riesgo:* si debe poder ajustar precios, cambia el rol.
- **decisión diferida** — Mano de obra por horas, descuentos y facturación quedan fuera de este ciclo a propósito.
- **área no formulable** — Cómo se gestionan las compras y los ajustes de stock. Se verá cuando se especifique el módulo de inventario.
