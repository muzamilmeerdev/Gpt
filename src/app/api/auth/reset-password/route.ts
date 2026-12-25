import { NextRequest, NextResponse } from "next/server";
import { jsonError, supabaseConfig } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    const { accessToken, password } = await request.json();
    if (!accessToken || typeof password !== "string" || password.length < 8) {
      return NextResponse.json({ error: "A valid recovery link and an 8-character password are required." }, { status: 400 });
    }
    const { url, anonKey } = supabaseConfig();
    const response = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.msg || data.message || "Password reset failed.");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error, 400);
  }
}
