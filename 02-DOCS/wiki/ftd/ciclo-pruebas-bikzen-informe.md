# Informe final del ciclo de pruebas de Bikzen

Fecha: 2026-12-21. Pruebas contra producción con el usuario de pruebas. No se crearon ventas ni cierres de caja nuevos en la última tanda.

**Alcance (decidido el 2026-12-22):** las historias del proyecto KAN son de Fint y quedan fuera del ciclo de Bikzen. Sus resultados de la tabla son de Fint y no confirman requisitos de Bikzen. Solo cuentan las historias BIKZEN-14, 15 y 16. KAN-14 no se probó por esto.

## Historias

| Historia | Resultado | Bugs |
|---|---|---|
| KAN-5 (venta rápida) | C1, C2, C4, C5 pasan. C6 corregido y verificado. C3 queda para decisión humana. C7 manual | BIKZEN-1 (fijado), BIKZEN-2 (`necesita-humano`) |
| KAN-6 (productos) | C3 y C6 pasan. C8 en `test.fixme` por crear duplicados | BIKZEN-3, BIKZEN-4, BIKZEN-5 |
| KAN-7 (ventas) | C6 pasa, con reserva (el mensaje es de sesiones, no de ventas) | BIKZEN-6, BIKZEN-7, BIKZEN-8 |
| KAN-8 (aviso de stock) | Bloque funcional OK. C7 sin decidir | BIKZEN-9, BIKZEN-10 |
| KAN-9 (equipo) | Funcionalidad inexistente | BIKZEN-11 |
| KAN-10 (lugares) | Funcionalidad inexistente | BIKZEN-12 |
| KAN-11 (transferir) | Funcionalidad inexistente | BIKZEN-13 |
| KAN-12 | Bloqueada por BIKZEN-11, 12 y 13. Comentada | — |
| BIKZEN-15 (servicio rápido en Puesto) | Entrada falla. C1 a C4 sin probar | BIKZEN-17 |
| BIKZEN-16 (cobrar deudas) | C1 pasa (con reserva). C2 falla. C3 a C5 sin probar | BIKZEN-18 |
| BIKZEN-14 (detalle de caja) | C1, C2 y C6 fallan. C3 y C4 sin probar. C5 parcial | BIKZEN-19 |

Fuera del ciclo: KAN-27 a KAN-30 (requisitos de Fint, sacadas por el usuario).

## Números

- Bugs creados: 16 (BIKZEN-1 a 13, 17, 18, 19).
- Bugs corregidos: 1 (BIKZEN-1, desplegado el 2026-12-20 en hosting).
- Con `necesita-humano`: 1 (BIKZEN-2, decisión de negocio).

## Cambios en git

- Commits: `de81746` (fix C6 en `PuestoScreen`), `fadcc31` y `c309f30` (suite Playwright de KAN-5), `842a3fb` (registro del ciclo KAN-5), `960d6d3` (cierre automático de la documentación FTD).
- PR #1 mergeado a `main` como `2940b13`.
- Sin commitear: los tests de KAN-6 a KAN-11 y de BIKZEN-14, 15 y 16 en `web/e2e/`, y este informe.
- Pendiente: `stash@{0}` con versiones de `.rsc.json` y `.claude/rsc-bootstrap.mjs`.

## Pendientes y riesgos

- Validez de los bugs KAN: BIKZEN-1 a 13 describen requisitos de Fint. Hay que confirmar que aplican a Bikzen. BIKZEN-1 ya se corrigió con base en un criterio de Fint.
- Duplicados en producción: tres productos "PRUEBA E2E KAN-6 - no vender" con stock 0. Siguen ahí porque no se conoce el tenant del usuario de pruebas.
- KAN-8 C7: falta decidir si "Sin stock" o "agotado" es un bug.
- Stash: falta decidir si se elimina.
