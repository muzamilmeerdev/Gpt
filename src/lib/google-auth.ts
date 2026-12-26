import { createHash, randomBytes } from "node:crypto";
import type { AuthUser } from "./supabase";

export const callbackPath = "/api/auth/google/callback";
export const verifierCookie = {
  name: "openchat_google_pkce",
  path: callbackPath,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

export function googleAuthorization(supabaseUrl: string, origin: string) {
  const verifier = randomBytes(32).toString("base64url");
  const url = new URL("/auth/v1/authorize", supabaseUrl);
  url.search = new URLSearchParams({
    provider: "google",
    redirect_to: new URL(callbackPath, origin).href,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "s256",
    prompt: "select_account",
  }).toString();
  return { url, verifier };
}

export function verifiedGoogleUser(user?: AuthUser) {
  // Only trust the provider identity returned by the server-side exchange.
  // A user can edit their own user_metadata.
  const email = user?.email?.trim().toLowerCase();
  return Boolean(user?.id && email && user.email_confirmed_at && user.identities?.some(
    ({ provider, identity_data }) => provider === "google"
      && identity_data?.email_verified === true
      && identity_data.email?.trim().toLowerCase() === email,
  ));
}
