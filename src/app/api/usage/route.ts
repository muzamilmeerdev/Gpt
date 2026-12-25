import { NextRequest, NextResponse } from "next/server";
import { dbRequest, jsonError, requireUser } from "@/lib/supabase";

type UsageEvent = { provider: string; model: string; prompt_tokens: number; completion_tokens: number; created_at: string };

export async function GET(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const events: UsageEvent[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const batch = await dbRequest<UsageEvent[]>(auth.accessToken, "usage_events", "GET", `select=provider,model,prompt_tokens,completion_tokens,created_at&user_id=eq.${auth.user.id}&created_at=gte.${monthStart.toISOString()}&order=id.desc&limit=${pageSize}&offset=${offset}`);
      events.push(...batch);
      if (batch.length < pageSize) break;
    }
    return NextResponse.json({
      usage: {
        requests: events.length,
        promptTokens: events.reduce((total, event) => total + event.prompt_tokens, 0),
        completionTokens: events.reduce((total, event) => total + event.completion_tokens, 0),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
