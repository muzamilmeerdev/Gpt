import { dbRequest } from "@/lib/supabase";
import { decryptSecret } from "@/lib/secrets";

type StoredSettings = {
  provider: string;
  model: string;
  endpoint: string | null;
  encrypted_api_key: string | null;
  temperature: number;
  max_tokens: number;
};

export async function getDecryptedSettings(accessToken: string, userId: string) {
  const rows = await dbRequest<StoredSettings[]>(accessToken, "user_settings", "GET", `select=provider,model,endpoint,encrypted_api_key,temperature,max_tokens&user_id=eq.${userId}&limit=1`);
  const stored = rows[0];
  return stored ? {
    provider: stored.provider,
    model: stored.model,
    endpoint: stored.endpoint,
    apiKey: stored.encrypted_api_key ? decryptSecret(stored.encrypted_api_key) : "",
    temperature: stored.temperature,
    maxTokens: stored.max_tokens,
  } : null;
}
