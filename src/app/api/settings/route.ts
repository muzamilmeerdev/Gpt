import { NextRequest, NextResponse } from "next/server";
import { dbRequest, jsonError, requireUser } from "@/lib/supabase";
import { encryptSecret } from "@/lib/secrets";
import { hostedChat } from "@/lib/hosted-ai";
import { GROQ_MODEL, selectModel } from "@/lib/ai-models";

type StoredSettings = {
  provider: string;
  model: string;
  endpoint: string | null;
  encrypted_api_key: string | null;
  temperature: number;
  max_tokens: number;
};

export async function GET(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const rows = await dbRequest<StoredSettings[]>(auth.accessToken, "user_settings", "GET", `select=provider,model,endpoint,encrypted_api_key,temperature,max_tokens&user_id=eq.${auth.user.id}&limit=1`);
    const settings = rows[0] ?? null;
    const sharedGroq = Boolean(process.env.GROQ_API_KEY?.trim());
    const hasApiKey = Boolean(settings?.encrypted_api_key);
    const selection = selectModel(settings, hasApiKey, sharedGroq, process.env.OPENAI_MODEL || undefined);
    const hostedModel = sharedGroq ? GROQ_MODEL : (await hostedChat())?.model ?? null;
    return NextResponse.json({
      hostedProvider: sharedGroq ? "groq" : hostedModel ? "openai" : null,
      hostedModel,
      settings: {
        ...selection,
        endpoint: settings?.endpoint ?? null,
        hasApiKey,
        temperature: settings?.temperature ?? 0.7,
        maxTokens: settings?.max_tokens ?? 2048,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const input = await request.json();
    const provider = ["openai", "anthropic", "google", "groq", "custom"].includes(input.provider) ? input.provider : null;
    const model = typeof input.model === "string" ? input.model.trim().slice(0, 120) : "";
    const endpoint = typeof input.endpoint === "string" ? input.endpoint.trim() : null;
    if (!provider || !model) return NextResponse.json({ error: "Choose a provider and model." }, { status: 400 });
    if (provider === "custom") {
      let parsed: URL;
      try { parsed = new URL(endpoint || ""); } catch { return NextResponse.json({ error: "Enter a valid HTTPS API endpoint." }, { status: 400 }); }
      if (parsed.username || parsed.password || (parsed.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && parsed.hostname === "localhost" && parsed.protocol === "http:"))) {
        return NextResponse.json({ error: "Custom API endpoints must use HTTPS without embedded credentials." }, { status: 400 });
      }
      if (process.env.NODE_ENV === "production") {
        const allowed = (process.env.CUSTOM_API_ALLOWED_HOSTS || "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
        if (!allowed.includes(parsed.hostname.toLowerCase())) return NextResponse.json({ error: "Custom API host is not approved by the server administrator." }, { status: 400 });
      }
    }
    const current = await dbRequest<Array<Pick<StoredSettings, "provider" | "encrypted_api_key">>>(auth.accessToken, "user_settings", "GET", `select=provider,encrypted_api_key&user_id=eq.${auth.user.id}&limit=1`);
    let encryptedApiKey = current[0]?.provider === provider ? current[0].encrypted_api_key : null;
    if (input.clearApiKey) encryptedApiKey = null;
    if (typeof input.apiKey === "string" && input.apiKey.trim()) encryptedApiKey = encryptSecret(input.apiKey.trim());
    const temperature = Number(input.temperature ?? 0.7);
    const maxTokens = Number(input.maxTokens ?? 2048);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2 || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 32768) {
      return NextResponse.json({ error: "Temperature must be 0–2 and max tokens 1–32768." }, { status: 400 });
    }
    await dbRequest(auth.accessToken, "user_settings", "POST", "on_conflict=user_id", {
      user_id: auth.user.id,
      provider,
      model,
      endpoint: provider === "custom" ? endpoint : null,
      encrypted_api_key: encryptedApiKey,
      temperature,
      max_tokens: maxTokens,
      updated_at: new Date().toISOString(),
    }, "resolution=merge-duplicates,return=minimal");
    return NextResponse.json({ ok: true, hasApiKey: Boolean(encryptedApiKey) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const rows = await dbRequest<StoredSettings[]>(auth.accessToken, "user_settings", "GET", `select=provider,model,endpoint,encrypted_api_key,temperature,max_tokens&user_id=eq.${auth.user.id}&limit=1`);
    const existing = rows[0];
    if (!existing) return NextResponse.json({ error: "Settings not found." }, { status: 404 });
    await dbRequest(auth.accessToken, "user_settings", "POST", "on_conflict=user_id", { ...existing, user_id: auth.user.id, encrypted_api_key: null, updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

