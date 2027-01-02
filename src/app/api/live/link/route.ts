import { NextRequest, NextResponse } from "next/server";
import { requireUser, supabaseConfig } from "@/lib/supabase";
import { issueVoiceGrant } from "@/lib/phone-voice";
import { issueNumberRoom } from "@/lib/number-pairing";

const headers = { "Cache-Control": "private, no-store" };

// The Android app needs the same public Realtime connection info as the web client.
// Only publish explicitly public-format keys. Never expose an admin or legacy key.
export async function GET(request: NextRequest) {
  const { url, anonKey } = supabaseConfig();
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(anonKey)) {
    return NextResponse.json({ error: "Remote sharing is unavailable." }, { status: 503, headers });
  }
  const config = { url: url.replace("https:", "wss:") + "/realtime/v1/websocket", publishableKey: anonKey };
  if (request.headers.get("x-screen-numbers") === "1") {
    try { return NextResponse.json({ ...config, numbers: issueNumberRoom() }, { headers }); }
    catch { /* A deployment without the signing key can still pair via QR. */ }
  }
  return NextResponse.json(config, { headers });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("x-zilmivo-voice-setup") !== "1" || !await requireUser(request)) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  return NextResponse.json({ grant: issueVoiceGrant() }, { headers });
}
