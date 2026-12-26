import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { googleAuthorization, verifiedGoogleUser, verifierCookie } from "../src/lib/google-auth.ts";

const email = "user@example.com";
const identity = { provider: "google", identity_data: { email, email_verified: true } };
const user = {
  id: "example",
  email,
  email_confirmed_at: "2026-01-01T12:00:00Z",
  identities: [identity],
};

test("Google login binds the Supabase exchange to a fresh browser verifier", () => {
  const origin = "https://app.example";
  const base = "https://auth.example";
  const { url, verifier } = googleAuthorization(base, origin);
  assert.match(verifier, /^[\w-]{43}$/);
  assert.notEqual(verifier, googleAuthorization(base, origin).verifier);
  assert.equal(url.origin + url.pathname, base + "/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "google");
  assert.equal(url.searchParams.get("prompt"), "select_account");
  assert.equal(url.searchParams.get("redirect_to"), origin + "/api/auth/google/callback");
  assert.equal(url.searchParams.get("code_challenge_method"), "s256");
  assert.equal(url.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  assert.equal(url.href.includes(verifier), false);
  assert.equal(verifierCookie.path, "/api/auth/google/callback");
  assert.equal(verifierCookie.httpOnly, true);
  assert.equal(verifierCookie.sameSite, "lax");
});

test("Google login accepts a verified email including a matching linked account", () => {
  assert.equal(verifiedGoogleUser(user), true);
  assert.equal(verifiedGoogleUser({
    ...user, email: email.toUpperCase(), identities: [{ provider: "email" }, identity],
  }), true);
});

test("Google login rejects unconfirmed, mismatched and user-supplied verification", () => {
  assert.equal(verifiedGoogleUser(), false);
  for (const override of [
    { id: "" }, { email: "" }, { email: "other@example.com" }, { email_confirmed_at: null },
    { identities: [{ ...identity, provider: "email" }] },
    { identities: [{ provider: "google" }] },
    { identities: [{ provider: "google", identity_data: { email, email_verified: false } }] },
    { identities: [{ provider: "google", identity_data: { email, email_verified: "true" } }] },
    { identities: [], user_metadata: { email, email_verified: true, provider: "google" } },
  ]) assert.equal(verifiedGoogleUser({ ...user, ...override }), false);
});
