import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

const RULES_PATH = resolve(__dirname, "../../../firestore.rules");

// Separate emulator project so the other rules suites do not clear this one.
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-bikzen-registry-rules",
    firestore: { rules: readFileSync(RULES_PATH, "utf8") },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

// The company registry is written by the backend only. Even a platform superadmin token
// is refused here, so the rules never grant access by themselves.
describe("company registry", () => {
  it("no client can read or write a company registry document", async () => {
    const superadmin = env.authenticatedContext("super", { superadmin: true }).firestore();
    const admin = env.authenticatedContext("admin", { tenantId: "t1", role: "admin" }).firestore();
    const anon = env.unauthenticatedContext().firestore();

    for (const db of [superadmin, admin, anon]) {
      await assertFails(db.doc("tenants/t1").get());
      await assertFails(db.doc("tenants/t1").set({ name: "Hack" }));
    }
  });
});
