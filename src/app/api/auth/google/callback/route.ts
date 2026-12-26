import { NextRequest, NextResponse } from "next/server";
import { verifiedGoogleUser, verifierCookie } from "@/lib/google-auth";
import { siteUrl } from "@/lib/site";
import { setSessionCookies, supabaseAuth } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const origin = process.env.NODE_ENV === "production" ? siteUrl : request.nextUrl.origin;
  const finish = (error?: "cancelled" | "failed" | "unverified") => {
    const destination = new URL("/", origin);
    if (error) destination.searchParams.set("google", error);
    const response = NextResponse.redirect(destination, 303);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.cookies.set({ ...verifierCookie, value: "", maxAge: 0 });
    return response;
  };

  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const verifier = request.cookies.get(verifierCookie.name)?.value;
  if (params.get("error") === "access_denied") return finish("cancelled");
  if (request.nextUrl.origin !== origin || params.has("error") || !code || !verifier
    || !/^[\w-]{43}$/.test(verifier)) return finish("failed");

  try {
    const session = await supabaseAuth("token?grant_type=pkce", {
      auth_code: code,
      code_verifier: verifier,
    });
    if (!verifiedGoogleUser(session.user)) return finish("unverified");
    const response = finish();
    setSessionCookies(response, session);
    return response;
  } catch {
    return finish("failed");
  }
}
