// The owner's real shop. Automated tests must never run in it.
const REAL_TENANT = 'bikzen';

// Throws unless the signed-in user clearly belongs to another shop.
export function assertTestAccount(idToken: unknown): void {
  let tenantId: unknown;
  try {
    tenantId = JSON.parse(Buffer.from(String(idToken).split('.')[1] ?? '', 'base64url').toString()).tenantId;
  } catch {
    // Unreadable token: handled below as an unknown shop.
  }
  if (typeof tenantId !== 'string' || tenantId === '') {
    throw new Error('Could not tell which shop the test user belongs to. Tests stopped.');
  }
  if (tenantId === REAL_TENANT) {
    throw new Error(`The test user belongs to "${REAL_TENANT}", the real shop. Tests stopped: set a user from a test shop in web/e2e/.env.`);
  }
}
