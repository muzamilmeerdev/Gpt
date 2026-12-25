// Netlify supplies these at runtime. Never expose the gateway credentials to the client.
export function hostedChat() {
  const base = process.env.OPENAI_BASE_URL;
  const apiKey = process.env.OPENAI_API_KEY;
  const gateway = process.env.NETLIFY_AI_GATEWAY_URL;
  if (!gateway || !base || !apiKey || !URL.canParse(base) || !URL.canParse(gateway)) return null;

  const url = new URL(base);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.origin !== new URL(gateway).origin) return null;
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "") + "/v1/chat/completions";
  return { apiKey, endpoint: url.toString(), model: "gpt-4o-mini" };
}
