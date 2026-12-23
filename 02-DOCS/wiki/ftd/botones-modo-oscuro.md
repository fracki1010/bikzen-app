---
author: claude
branch: main
status: done
---

# Readable main buttons in dark mode

## Intent
Approved by the owner on 2026-12-23: in dark mode the text of "Iniciar sesión" is almost unreadable.

## Cause
The buttons mixed two color pairs: the `primary-container` background with the `on-primary` text. In light mode that text is white. In dark mode it is dark green on green, 2.41:1.

## Scope
- The 17 places with that mix (sign-in, save, new, notices, theme choice) use white text: 5.47:1 in both themes.
- Seven of them turn light green on hover in dark mode, so on hover they keep the dark text: 7.77:1.
- Light mode looks the same.

## Checklist (ticked only with observed proof under Evidence)
- [x] White text on the main buttons
- [x] Published and checked in production

## Evidence
- Web 247/247, types, lint and build clean.
- Independent review: no defects.
- Local build, dark and light, every write blocked, none attempted: sign-in, Stock, Perfil, Clientes and Catálogo measured white on green. The hover color was calculated, not seen.
- Published on 2026-12-23 with the owner's yes (`fa9808a`, web only). Production with the test user, dark and light, every write blocked, none attempted: sign-in, Stock, Catálogo, Perfil and the new supply form show white text. On hover in dark mode "Guardar insumo" shows dark text on light green. No errors.

## Next step
Nothing pending.
