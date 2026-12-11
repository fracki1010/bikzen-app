// Copies the built @bikzen/shared package into functions/vendor so the
// Cloud Functions upload (which only contains functions/) can resolve it.
// shared has no runtime dependencies, so copying dist and package.json is enough.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "functions", "vendor", "shared");

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(join(root, "shared", "dist"), join(target, "dist"), { recursive: true });
cpSync(join(root, "shared", "package.json"), join(target, "package.json"));
console.log(`vendored @bikzen/shared into ${target}`);
