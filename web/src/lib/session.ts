import { useEffect, useState } from "react";
import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from "firebase/auth";
import { setTokenProvider } from "./api";

export type Session =
  | { status: "loading" }
  | { status: "signed-out" }
  // Platform superadmin: manages companies only, never a shop.
  | { status: "platform" }
  | { status: "signed-in"; role: "admin" | "staff" };

// Role and superadmin come from the custom claims set by the backend; the client never chooses them.
export function sessionFromClaims(claims: { role?: unknown; tenantId?: unknown; superadmin?: unknown } | null): Session {
  if (!claims) return { status: "signed-out" };
  if (claims.superadmin === true) return { status: "platform" };
  const { role, tenantId } = claims;
  if (typeof tenantId !== "string" || (role !== "admin" && role !== "staff")) return { status: "signed-out" };
  return { status: "signed-in", role };
}

// Firebase config comes from build-time env vars. Without them, the app stays signed out.
function config() {
  const env = import.meta.env;
  const apiKey = env.VITE_FIREBASE_API_KEY as string | undefined;
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined;
  const projectId = env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  if (!apiKey || !authDomain || !projectId) return null;
  return { apiKey, authDomain, projectId };
}

let cachedAuth: Auth | null | undefined;
function firebaseAuth(): Auth | null {
  if (cachedAuth !== undefined) return cachedAuth;
  const cfg = config();
  if (!cfg) {
    cachedAuth = null;
    return cachedAuth;
  }
  const app: FirebaseApp = getApps()[0] ?? initializeApp(cfg);
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export async function signIn(email: string, password: string): Promise<void> {
  const auth = firebaseAuth();
  if (!auth) throw new Error("Sign-in is not configured");
  await signInWithEmailAndPassword(auth, email, password);
}

export async function signOut(): Promise<void> {
  const auth = firebaseAuth();
  if (auth) await firebaseSignOut(auth);
}

export function useSession(): Session {
  // "loading" until Firebase reports the stored user, so a reload never flashes the sign-in form.
  const [session, setSession] = useState<Session>({ status: "loading" });

  useEffect(() => {
    const auth = firebaseAuth();
    if (!auth) {
      // oxlint-disable-next-line react/set-state-in-effect -- only without Firebase config; runs once
      setSession({ status: "signed-out" });
      return;
    }
    return onAuthStateChanged(auth, async (user: User | null) => {
      if (!user) {
        setTokenProvider(async () => null);
        setSession({ status: "signed-out" });
        return;
      }
      setTokenProvider(() => user.getIdToken());
      const result = await user.getIdTokenResult();
      setSession(sessionFromClaims(result.claims as { role?: unknown; tenantId?: unknown; superadmin?: unknown }));
    });
  }, []);

  return session;
}
