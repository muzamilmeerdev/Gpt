export const GROQ_MODEL = "openai/gpt-oss-120b";

type Selection = { provider: string; model: string };

// Only migrate the former keyless Groq default. Personal keys and explicit
// provider choices should continue to use the account's own configuration.
export function selectModel(saved: Selection | null, hasPersonalKey: boolean, sharedGroq: boolean, openAIModel = "gpt-4o-mini"): Selection {
  if (sharedGroq && !hasPersonalKey && (!saved ||
    (saved.provider === "groq" && saved.model === "llama-3.3-70b-versatile"))) {
    return { provider: "groq", model: GROQ_MODEL };
  }
  return saved
    ? { provider: saved.provider, model: saved.model }
    : { provider: "openai", model: openAIModel };
}
