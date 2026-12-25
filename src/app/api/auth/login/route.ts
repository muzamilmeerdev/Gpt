import { NextRequest, NextResponse } from "next/server";
import { jsonError, setSessionCookies, supabaseAuth } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();
    if (!email?.trim() || !password) return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    const session = await supabaseAuth("token?grant_type=password", {
      email: email.trim().toLowerCase(),
      password,
    });
    if (!session.user || !session.access_token || !session.refresh_token) {
      throw new Error("The identity provider did not return a valid login session.");
    }
    const response = NextResponse.json({
      user: { id: session.user.id, name: session.user.user_metadata?.name || session.user.email?.split("@")[0] || "User", email: session.user.email },
    });
    setSessionCookies(response, session);
    return response;
  } catch (error) {
    return jsonError(error, 401);
  }
}
