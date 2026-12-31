import { NextRequest, NextResponse } from "next/server";
import { requireUser, supabaseConfig } from "@/lib/supabase";
import { issueVoiceGrant } from "@/lib/phone-voice";

const headers = { "Cache-Control": "private, no-store" };

// The Android app needs the same public Realtime connection info as the web client.
// Only publish explicitly public-format keys. Never expose an admin or legacy key.
export async function GET() {
  const { url, anonKey } = supabaseConfig();
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(anonKey)) {
    return NextResponse.json({ error: "Remote sharing is unavailable." }, { status: 503, headers });
  }
  return NextResponse.json({ url: url.replace("https:", "wss:") + "/realtime/v1/websocket", publishableKey: anonKey }, { headers });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("x-zilmivo-voice-setup") !== "1" || !await requireUser(request)) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  return NextResponse.json({ grant: issueVoiceGrant() }, { headers });
}
