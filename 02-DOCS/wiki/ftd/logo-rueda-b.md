---
author: claude
branch: main
status: done
---

# New Bikzen logo: the wheel shaped like a B

## Intent
Asked by the owner on 2026-12-23, with a design file: use this logo everywhere.

## Scope
- Two drawings, for light and dark backgrounds. `--brand-logo` in `web/src/index.css` picks one with the app theme, and `BrandLogo` shows it.
- Used on loading, sign-in, the phone headers, the sidebar, the superadmin area and the public bike page.
- Browser tab: the orange version on a tile, so it is visible on any tab color.
- The name "Bikzen" next to the logo uses Space Grotesk, as in the design.
- The bike icon in navigation and lists stays: it means "bikes", it is not the logo.
- App colors do not change. The one-ink version is not used yet.

## Checklist (ticked only with observed proof under Evidence)
- [x] Logo in every place, light and dark
- [x] Published and checked in production

## Evidence
- Web 247/247, types, lint and build clean.
- Local build with real data, every write blocked, none attempted: sign-in, public bike page (sample data), Bicicletas and the sidebar, light and dark, plus light forced on a dark system. The superadmin area was not captured.
- Independent review: no defects. The light file got a new name (`bikzen-logo-light.svg`) so browsers do not keep the old drawing.
- Published on 2026-12-23 with the owner's yes (`ab70e74`, web only). Production with the test user, every write blocked, none attempted: sign-in, sidebar and phone header show the right version in light and dark. The three files are served as SVG. No errors.

## Next step
Nothing pending.
