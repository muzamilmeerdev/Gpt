import assert from "node:assert/strict";
import test from "node:test";
import { searchAnswer, searchPayload } from "../src/lib/web-search.ts";
import { GROQ_MODEL } from "../src/lib/ai-models.ts";

test("web requests require browser search with a single current question", () => {
  const payload = searchPayload("Current release?", GROQ_MODEL, new Date("2026-04-01T23:00:00Z"));
  assert.equal(payload.model, GROQ_MODEL);
  assert.deepEqual(payload.tools, [{ type: "browser_search" }]);
  assert.equal(payload.tool_choice, "required");
  assert.equal(payload.stream, false);
  assert.equal(payload.messages.length, 2);
  assert.match(payload.messages[0].content, /2026-04-01/);
  assert.deepEqual(payload.messages[1], { role: "user", content: "Current release?" });
});

test("web answers retain inline links and hide internal page markers", () => {
  const answer = "See [the docs](https://example.com/release).";
  assert.equal(searchAnswer({ content: answer + " 〖2†L6-L10〗" }), answer);
});

test("browser and search results become unique Markdown links without private tool text", () => {
  const answer = searchAnswer({ content: "Latest update 【2†L1】", executed_tools: [
    { browser_results: [{ url: "https://www.example.org/a" }, {url:"javascript:alert(1)"}] },
    { search_results: { results: [{ url: "https://example.org/b" }, {url:"https://user:pass@example.com"}] } },
    { output: "Sensitive snippet (https://docs.example.com/release)" }
  ] });
  assert.equal(answer, "Latest update\n\n**Web results**\n\n[example.org](<https://www.example.org/a>) · [docs.example.com](<https://docs.example.com/release>)");
});

test("empty responses fail clearly and missing citations are flagged", () => {
  assert.throws(() => searchAnswer({ content: "" }), /no answer/);
  assert.match(searchAnswer({ content: "No matches" }), /No source links/);
});

test("a provider search page never appears as a source or hides the official result", () => {
  const query = "https://exa.ai/search?q=site%3Apython.org+release";
  const answer = searchAnswer({
    content: "See [release notes](" + query + ").",
    executed_tools: [
      { browser_results: [{ url: query }, { url: "https://www.python.org/downloads/" }] },
      { output: "Search (" + query + ")" },
    ],
  });
  assert.match(answer, /python\.org\/downloads/);
  assert.doesNotMatch(answer, /exa\.ai|site%3A/);
});
