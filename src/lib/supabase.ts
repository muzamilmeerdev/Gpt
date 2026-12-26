import { NextRequest, NextResponse } from "next/server";

export type SessionUser = { id: string; email: string; name: string };
export type AuthUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  identities?: {
    provider: string;
    identity_data?: { email?: string; email_verified?: boolean };
  }[];
  user_metadata?: { name?: string };
};
export type AuthSession = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: AuthUser;
  id?: string;
  email?: string;
  user_metadata?: { name?: string };
};

export function supabaseConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Set SUPABASE_URL and SUPABASE_ANON_KEY in .env.local.");
  return { url, anonKey };
}

export async function supabaseAuth(path: string, body: object) {
  const { url, anonKey } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: anonKey },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.msg || data.message || data.error_description || data.error || "Authentication request failed.");
  }
  return data as AuthSession;
}

export async function authUser(accessToken: string): Promise<SessionUser | null> {
  const { url, anonKey } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const data = await response.json();
  return {
    id: data.id,
    email: data.email || "",
    name: data.user_metadata?.name || data.email?.split("@")[0] || "User",
  };
}

export function setSessionCookies(response: NextResponse, session: AuthSession) {
  const common = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  if (!session.access_token || !session.refresh_token) throw new Error("The identity provider did not return a valid session.");
  response.cookies.set("openchat_access", session.access_token, { ...common, maxAge: session.expires_in || 3600 });
  response.cookies.set("openchat_refresh", session.refresh_token, { ...common, maxAge: 60 * 60 * 24 * 30 });
}

export function clearSessionCookies(response: NextResponse) {
  response.cookies.set("openchat_access", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  response.cookies.set("openchat_refresh", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}

export async function requireUser(request: NextRequest) {
  const accessToken = request.cookies.get("openchat_access")?.value;
  if (!accessToken) return null;
  const user = await authUser(accessToken);
  return user ? { user, accessToken } : null;
}

export async function dbRequest<T>(
  accessToken: string,
  table: string,
  method: string,
  query = "",
  body?: unknown,
  prefer?: string,
): Promise<T> {
  const { url, anonKey } = supabaseConfig();
  const response = await fetch(`${url}/rest/v1/${table}${query ? `?${query}` : ""}`, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Database request failed (${response.status}): ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : null) as T;
}

export function jsonError(error: unknown, status = 500) {
  return NextResponse.json({ error: error instanceof Error ? error.message : "Request failed." }, { status });
}
