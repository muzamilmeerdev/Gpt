import { test } from "node:test";
import assert from "node:assert/strict";
import { GROQ_MODEL, selectModel } from "../src/lib/ai-models.ts";

const legacy = { provider: "groq", model: "llama-3.3-70b-versatile" };
const shared = { provider: "groq", model: GROQ_MODEL };

test("Groq is the default only when a shared key is configured", () => {
  assert.deepEqual(selectModel(null, false, true), shared);
  assert.deepEqual(selectModel(null, false, false), { provider: "openai", model: "gpt-4o-mini" });
  assert.equal(selectModel(null, false, false, "alternate").model, "alternate");
});

test("upgrade the old Groq selection only for shared use", () => {
  assert.deepEqual(selectModel(legacy, false, true), shared);
  assert.deepEqual(selectModel(legacy, true, true), legacy);
  assert.deepEqual(selectModel(legacy, false, false), legacy);
});

test("respect other providers and only return public model metadata", () => {
  const saved = { provider: "custom", model: "other", apiKey: "private", endpoint: "private" };
  assert.deepEqual(selectModel(saved, true, true), { provider: "custom", model: "other" });
  assert.deepEqual(selectModel({provider: "groq", model: "other"}, false, true), {provider: "groq", model: "other"});
});
