import { NextRequest, NextResponse } from "next/server";
import { authUser, clearSessionCookies, setSessionCookies, supabaseAuth } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const accessToken = request.cookies.get("openchat_access")?.value;
    const refreshToken = request.cookies.get("openchat_refresh")?.value;
    if (refreshToken) {
      try {
        const session = await supabaseAuth("token?grant_type=refresh_token", { refresh_token: refreshToken });
        if (!session.access_token) throw new Error("Session refresh did not return an access token.");
        const user = await authUser(session.access_token);
        if (!user) throw new Error("Session refresh failed.");
        const response = NextResponse.json({ user });
        setSessionCookies(response, session);
        return response;
      } catch {
        const currentUser = accessToken ? await authUser(accessToken) : null;
        if (currentUser) return NextResponse.json({ user: currentUser });
      }
    }
    return NextResponse.json({ user: accessToken ? await authUser(accessToken) : null });
  } catch {
    const response = NextResponse.json({ user: null });
    clearSessionCookies(response);
    return response;
  }
}
