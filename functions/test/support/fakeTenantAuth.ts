import type { TenantAuth } from "../../src/repositories/tenantRepository";

// In-memory stand-in for the Firebase Auth admin calls used to create a company's first admin.
export function fakeTenantAuth(options: { failClaims?: boolean } = {}) {
  const users = new Map<string, { email: string; claims?: Record<string, unknown> }>();
  let counter = 0;
  const auth = {
    users,
    async createUser({ email }: { email: string }) {
      if ([...users.values()].some((u) => u.email === email)) {
        throw Object.assign(new Error("exists"), { code: "auth/email-already-exists" });
      }
      const uid = `fake-uid-${++counter}`;
      users.set(uid, { email });
      return { uid };
    },
    async setCustomUserClaims(uid: string, claims: Record<string, unknown>) {
      if (options.failClaims) throw new Error("claims failed");
      users.get(uid)!.claims = claims;
    },
    async generatePasswordResetLink(email: string) {
      return `https://example.test/reset?email=${encodeURIComponent(email)}`;
    },
    async deleteUser(uid: string) {
      users.delete(uid);
    },
  };
  return auth as typeof auth & TenantAuth;
}
