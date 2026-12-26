import { NextRequest, NextResponse } from "next/server";
import { googleAuthorization, verifierCookie } from "@/lib/google-auth";
import { siteUrl } from "@/lib/site";
import { supabaseConfig } from "@/lib/supabase";

async function googleEnabled() {
  try {
    const { url, anonKey } = supabaseConfig();
    const response = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    return response.ok && (await response.json()).external?.google === true;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const validHost = process.env.NODE_ENV !== "production" || request.nextUrl.origin === siteUrl;
  return NextResponse.json({ enabled: validHost && await googleEnabled() }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  const origin = process.env.NODE_ENV === "production" ? siteUrl : request.nextUrl.origin;
  if (request.headers.get("origin") !== origin || request.nextUrl.origin !== origin) {
    return new NextResponse(null, { status: 403 });
  }
  if (!await googleEnabled()) {
    return NextResponse.redirect(new URL("/?google=unavailable", origin), 303);
  }
  const { url, verifier } = googleAuthorization(supabaseConfig().url, origin);
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set({ ...verifierCookie, value: verifier, maxAge: 600 });
  return response;
}
