import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookies, supabaseConfig } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  const accessToken = request.cookies.get("openchat_access")?.value;
  if (accessToken) {
    try {
      const { url, anonKey } = supabaseConfig();
      const result = await fetch(url + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: anonKey, Authorization: "Bearer " + accessToken }, cache: "no-store" });
      if (!result.ok) console.warn("Could not revoke the upstream session.");
    } catch { console.warn("Could not revoke the upstream session."); }
  }
  const response = NextResponse.json({ ok: true });
  clearSessionCookies(response);
  return response;
}
