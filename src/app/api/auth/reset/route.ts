import { NextRequest, NextResponse } from "next/server";
import { jsonError, supabaseAuth } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();
    if (!email?.trim()) return NextResponse.json({ error: "Email is required." }, { status: 400 });
    const redirectTo = new URL("/reset-password", request.url).toString();
    await supabaseAuth(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
      email: email.trim().toLowerCase(),
      gotrue_meta_security: {},
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error, 400);
  }
}
