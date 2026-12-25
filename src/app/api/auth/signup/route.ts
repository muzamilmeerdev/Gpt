import { NextRequest, NextResponse } from "next/server";
import { jsonError, setSessionCookies, supabaseAuth, supabaseConfig } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    const { name, email, password } = await request.json();
    if (!name?.trim() || !email?.trim() || !password || password.length < 8) {
      return NextResponse.json({ error: "Name, valid email and an 8-character password are required." }, { status: 400 });
    }
    supabaseConfig();
    const session = await supabaseAuth(`signup?redirect_to=${encodeURIComponent(new URL(request.url).origin)}`, {
      email: email.trim().toLowerCase(),
      password,
      data: { name: name.trim() },
    });
    const user = session.user || (session.id ? { id: session.id, email: session.email, user_metadata: session.user_metadata } : null);
    if (!user) throw new Error("The identity provider did not return an account.");
    const response = NextResponse.json({
      user: { id: user.id, name: user.user_metadata?.name || name.trim(), email: user.email },
      confirmationRequired: !session.access_token,
    });
    if (session.access_token) setSessionCookies(response, session);
    return response;
  } catch (error) {
    return jsonError(error, 400);
  }
}
