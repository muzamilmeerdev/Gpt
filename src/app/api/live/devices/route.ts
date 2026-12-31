import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase";

const headers = { "Cache-Control": "private, no-store" };

// Issue short-lived, account-specific discovery keys. No phone or pairing data is stored.
export async function POST(request: NextRequest) {
  const auth = request.headers.get("x-zilmivo-devices") === "1" && await requireUser(request);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  const secret = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64");
  if (secret.length !== 32) return NextResponse.json({ error: "Use a pairing code." }, { status: 503, headers });
  const now = Date.now();
  const slot = Math.floor(now / 300000);
  const derive = (purpose: string) => createHmac("sha256", secret)
    .update("zilmivo:devices:v1:" + auth.user.id + ":" + purpose).digest();
  // Each side has the neighbouring windows so two devices can start across a clock boundary.
  const keys = [slot, slot - 1, slot + 1].map(index => derive(String(index)).toString("base64"));
  return NextResponse.json({ topic: derive("topic").toString("base64url"), now, keys }, { headers });
}
