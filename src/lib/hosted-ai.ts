import { getVercelOidcToken } from "@vercel/oidc";

// Only the display model is returned to the browser. Credentials stay in the request handler.
export async function hostedChat() {
  if (process.env.VERCEL === "1" || process.env.AI_GATEWAY_API_KEY) {
    const token = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null);
    if (!token) return null;
    return {
      apiKey: token,
      endpoint: "https://ai-gateway.vercel.sh/v1/chat/completions",
      model: "gpt-4o-mini",
      gatewayModel: "openai/gpt-4o-mini",
    };
  }

  const base = process.env.OPENAI_BASE_URL;
  const apiKey = process.env.OPENAI_API_KEY;
  const gateway = process.env.NETLIFY_AI_GATEWAY_URL;
  if (!gateway || !base || !apiKey || !URL.canParse(base) || !URL.canParse(gateway)) return null;

  const url = new URL(base);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.origin !== new URL(gateway).origin) return null;
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "") + "/v1/chat/completions";
  return { apiKey, endpoint: url.toString(), model: "gpt-4o-mini", gatewayModel: "gpt-4o-mini" };
}
