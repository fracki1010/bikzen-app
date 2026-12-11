// Assigns tenantId and role custom claims to an existing Firebase Auth user.
// Usage: node scripts/set-user-claims.mjs <email> <admin|staff> <tenantId>
// Needs GOOGLE_APPLICATION_CREDENTIALS pointing to a service account key with Auth admin rights.
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const ROLES = ["admin", "staff"];

export function parseClaimArgs(argv) {
  const email = (argv[0] ?? "").trim();
  const role = (argv[1] ?? "").trim();
  const tenantId = (argv[2] ?? "").trim();
  if (!email.includes("@")) return { error: "email must be a valid address" };
  if (!ROLES.includes(role)) return { error: `role must be one of: ${ROLES.join(", ")}` };
  if (tenantId === "") return { error: "tenantId is required" };
  return { email, role, tenantId };
}

async function main() {
  const parsed = parseClaimArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`Error: ${parsed.error}`);
    console.error("Usage: node scripts/set-user-claims.mjs <email> <admin|staff> <tenantId>");
    process.exit(1);
  }

  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();

  const user = await auth.getUserByEmail(parsed.email);
  // setCustomUserClaims replaces every claim, so keep the ones we do not manage.
  const claims = { ...(user.customClaims ?? {}), tenantId: parsed.tenantId, role: parsed.role };
  await auth.setCustomUserClaims(user.uid, claims);

  console.log(`Claims set for uid ${user.uid}: tenantId=${claims.tenantId}, role=${claims.role}`);
  console.log("The user must sign out and sign in again (or wait up to 1 hour) for the token to carry them.");
}

// Run only when executed directly, so the parser can be imported without side effects.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  });
}
