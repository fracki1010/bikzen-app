// Grants the platform superadmin claim to an existing Firebase Auth user.
// Usage: node scripts/set-superadmin-claim.mjs <email>
// Needs GOOGLE_APPLICATION_CREDENTIALS pointing to a service account key with Auth admin rights.
// The superadmin account must be a dedicated platform account: it must not carry a shop tenantId.
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

export function parseSuperadminArgs(argv) {
  const email = (argv[0] ?? "").trim();
  if (!email.includes("@")) return { error: "email must be a valid address" };
  return { email };
}

async function main() {
  const parsed = parseSuperadminArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`Error: ${parsed.error}`);
    console.error("Usage: node scripts/set-superadmin-claim.mjs <email>");
    process.exit(1);
  }

  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();

  const user = await auth.getUserByEmail(parsed.email);
  if (user.customClaims?.tenantId) {
    throw new Error("this account belongs to a shop; use a dedicated platform account for superadmin");
  }
  // setCustomUserClaims replaces every claim, so keep the ones we do not manage.
  const claims = { ...(user.customClaims ?? {}), superadmin: true };
  await auth.setCustomUserClaims(user.uid, claims);

  console.log(`Superadmin claim set for uid ${user.uid}`);
  console.log("The user must sign out and sign in again (or wait up to 1 hour) for the token to carry it.");
}

// Run only when executed directly, so the parser can be imported without side effects.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  });
}
