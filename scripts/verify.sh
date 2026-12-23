#!/usr/bin/env bash
# Verification gate: lint, typecheck, emulator-backed tests, and the web production build.
set -euo pipefail
cd "$(dirname "$0")/.."

npm run lint
npm run typecheck
npm run build:backend
npm run test:emulator
npm run build -w web
