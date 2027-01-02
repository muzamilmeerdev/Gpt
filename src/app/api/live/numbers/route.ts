import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase";
import { resolveNumberRoom, searchTopics, validChoices } from "@/lib/number-pairing";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => NextResponse.json({ error: "Cannot match this code." }, { status, headers });
// Best-effort per-instance throttle. Approval on the sharing phone is always required.
const attempts = new Map<string, { at: number; count: number }>();

export async function POST(request: NextRequest) {
  if (request.headers.get("x-screen-numbers") !== "1" || Number(request.headers.get("content-length")) > 512) return fail(400);
  const body = await request.json().catch(() => null);
  if (!validChoices(body?.digits)) return fail(400);
  const auth = await requireUser(request);
  if (!auth) return fail(401);
  const now = Date.now();
  const id = auth.user.id;
  let entry = attempts.get(id);
  if (!entry || now - entry.at > 60000) {
    if (attempts.size >= 4096) attempts.delete(attempts.keys().next().value!);
    entry = { at: now, count: 0 };
    attempts.set(id, entry);
  }
  if (++entry.count > 16) return fail(429);
  try {
    if (body.ticket === undefined) {
      return NextResponse.json({ channels: searchTopics(body.digits, now) }, { headers });
    }
    const room = resolveNumberRoom(body.digits, body.ticket, now);
    return room ? NextResponse.json({ room }, { headers }) : fail(404);
  } catch { return fail(503); }
}
