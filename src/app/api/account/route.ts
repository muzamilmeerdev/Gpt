import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireUser, supabaseConfig } from "@/lib/supabase";

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const { name } = await request.json();
    if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 80) {
      return NextResponse.json({ error: "Name must be between 1 and 80 characters." }, { status: 400 });
    }
    const { url, anonKey } = supabaseConfig();
    const response = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: anonKey, Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ data: { name: name.trim() } }),
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.msg || data.message || "Profile could not be updated.");
    return NextResponse.json({ user: { ...auth.user, name: data.user_metadata?.name || name.trim() } });
  } catch (error) {
    return jsonError(error);
  }
}
