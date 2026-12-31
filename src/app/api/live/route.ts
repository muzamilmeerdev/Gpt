import { NextRequest, NextResponse } from "next/server";
import { dbRequest, requireUser } from "@/lib/supabase";
import { validVoiceGrant } from "@/lib/phone-voice";
import { LIVE_FRAME_LIMIT, LIVE_MODEL, liveInput, parseLiveStep, visionPayload } from "@/lib/live-guide";

export const maxDuration = 60;

function respond(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  try {
    const voice = validVoiceGrant(request.headers.get("x-zilmivo-voice") || "");
    const auth = voice ? null : await requireUser(request);
    if (!auth && !voice) return respond({ error: "Log in again to use Zilmivo Live." }, 401);
    if (request.headers.get("x-zilmivo-live") !== "1" || !request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      return respond({ error: "Use Zilmivo Live to send a frame." }, 400);
    }
    if (Number(request.headers.get("content-length")) > LIVE_FRAME_LIMIT + 32_768) {
      return respond({ error: "That frame is too large. Try a smaller window." }, 413);
    }
    const key = process.env.GROQ_API_KEY?.trim();
    if (!key) return respond({ error: "Screen guidance isn’t configured on this server." }, 503);
    const form = await request.formData().catch(() => null);
    const input = form && liveInput(form);
    const payload = input && await visionPayload(input);
    if (!payload) return respond({ error: "Send a valid screen image and a short question." }, 400);

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]),
      redirect: "error",
      cache: "no-store",
    });
    if (response.status === 429 || response.status === 402) {
      return respond({ error: "Shared vision limit reached. Please try again later." }, 429);
    }
    if (!response.ok) return respond({ error: "Groq could not analyze this frame. Try again in a moment." }, 502);
    const data = await response.json();
    const step = parseLiveStep(data.choices?.[0]?.message?.content);
    if (!step) return respond({ error: "No clear guidance came back. Try a more specific question." }, 502);

    // Keep frames and session text out of chat history, file storage and logs.
    if (auth) await dbRequest(auth.accessToken, "usage_events", "POST", "", {
      user_id: auth.user.id, chat_id: null, provider: "groq", model: LIVE_MODEL,
      prompt_tokens: data.usage?.prompt_tokens ?? 0,
      completion_tokens: data.usage?.completion_tokens ?? 0,
    }, "return=minimal").catch(() => undefined);
    return respond(step);
  } catch {
    return respond({ error: "Screen guidance couldn’t finish. Check your connection and try again." }, 502);
  }
}
