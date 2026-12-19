---
author: claude
branch: ciclo-pruebas/2026-12-19
status: in-progress
---

# KAN-5: E2E de venta rápida (Jira BIKZEN)

## Intent
Probar los criterios de aceptación de KAN-5 contra producción con el usuario de pruebas, y reflejar el resultado en Jira BIKZEN.

## Scope
- Suite Playwright en `web/e2e/` (criterios 1 a 6). Criterio 7 queda manual (KAN-18).
- Producto de prueba `PRUEBA E2E - no vender` (50 u. al alta, stock 47 tras las corridas de criterios 4 y 5).
- No se toca código de la app en esta feature.

## Checklist (ticked only with observed proof under Evidence)
- [x] C1: buscar y agregar producto con cantidad (corrida 19/12, pasa)
- [x] C2: total se recalcula al cambiar cantidades y quitar (corrida 19/12, pasa)
- [ ] C3: medios de pago incluyen cheque y otro (falla: BIKZEN-2)
- [x] C4: venta confirmada queda registrada (corrida 19/12, pasa; solo verifica el mensaje "Venta registrada")
- [x] C5: confirmar descuenta stock (corrida 19/12, pasa)
- [ ] C6: no permite superar stock y muestra mensaje (falla: BIKZEN-1)
- [ ] C7: manual (KAN-18)

## Evidence
- Corrida completa 19/12 contra https://bikzen.web.app con el usuario de pruebas: 3 pasan (C2, C4, C5), 3 fallan (C1 por aserción mía, ya corregida; C3; C6), C7 `fixme`.
- C1 reejecutado tras corregir la aserción: pasa.
- C6 verificado a mano en el panel (sin cobrar): con 48 unidades y stock 47 no aparece "Stock insuficiente" y "Cobrar" queda habilitado. Ticket BIKZEN-1, relacionado con KAN-5.
- C3 verificado a mano: Puesto y "Dividir pago" solo ofrecen Efectivo, Transferencia, Mercado Pago y A cuenta. Ticket BIKZEN-2, relacionado con KAN-5.
- Ventas reales creadas por la corrida de C4 (1 unidad) y C5 (2 unidades): 2 ventas, 3 unidades consumidas, stock 50 → 47.

## Next
- Decidir si C3 se corrige en la app o si el criterio se ajusta (decisión del dueño).
- C6: corregir en código y verificar. La suite corre contra producción, así que la verificación requiere un deploy que este ciclo no hace.
- Pendiente: el criterio 4 solo verifica el mensaje, no fecha, total ni medio de pago.
