import test from "node:test";
import assert from "node:assert/strict";
import { LIVE_FRAME_LIMIT, liveInput, parseLiveStep, visionPayload } from "../src/lib/live-guide.ts";
import { SAMPLE_HEIGHT, SAMPLE_WIDTH, ScreenMonitor } from "../src/lib/screen-monitor.ts";

function example() {
  const form = new FormData();
  form.set("frame", new Blob([Uint8Array.of(255, 216, 255), new Uint8Array(30), Uint8Array.of(255, 217)], { type: "image/jpeg" }), "private-name.jpg");
  form.set("question", "  What next?  ");
  form.set("language", "Hinglish");
  form.set("goal", "Open settings");
  form.set("previous", "Select the menu");
  return form;
}

test("Auto guide ignores idle screens and tiny changes, then waits for a stable new view", () => {
  const monitor = new ScreenMonitor();
  const start = new Uint8ClampedArray(SAMPLE_WIDTH * SAMPLE_HEIGHT * 4);
  const menu = start.slice().fill(200, 0, 2000);
  assert.equal(monitor.check(menu, 1000), "unchanged");
  monitor.submitted(start, 1000);
  assert.equal(monitor.check(start.slice().fill(100, 0, 40), 3000), "unchanged");
  assert.equal(monitor.check(menu, 4000), "moving");
  assert.equal(monitor.check(start, 6000), "unchanged");
  assert.equal(monitor.check(menu, 8000), "moving");
  assert.equal(monitor.check(menu, 9500), "ready");
  monitor.submitted(menu, 9500);
  assert.equal(monitor.check(menu, 16000), "unchanged");
});

test("Automatic checks stay spaced out even after multiple manual submissions", () => {
  const monitor = new ScreenMonitor();
  const start = new Uint8ClampedArray(SAMPLE_WIDTH * SAMPLE_HEIGHT * 4);
  const newPage = start.slice().fill(150);
  monitor.submitted(start, 0);
  monitor.check(newPage, 1500);
  assert.equal(monitor.check(newPage, 3000), "waiting");
  assert.equal(monitor.check(newPage, 4500), "ready");
  monitor.submitted(newPage, 4500);
  monitor.submitted(start, 9700);
  monitor.check(newPage, 15000);
  assert.equal(monitor.check(newPage, 20000), "waiting");
  assert.equal(monitor.check(newPage, 62000), "ready");
});

test("Live sends only the current frame, goal, previous answer and question to the shared model", async () => {
  const form = example();
  form.set("history", "an unrelated chat");
  const payload = await visionPayload(liveInput(form));
  assert.equal(payload.messages.length, 2);
  assert.match(payload.messages[0].content, /Latin script/);
  const [question, image] = payload.messages[1].content;
  assert.deepEqual(JSON.parse(question.text), { goal: "Open settings", previousStep: "Select the menu", question: "What next?" });
  assert.match(image.image_url.url, /^data:image\/jpeg;base64,\/9j\//);
  assert.doesNotMatch(JSON.stringify(payload), /private-name|unrelated chat/);
});

test("Live rejects unsupported files, invalid languages and oversized context", async () => {
  for (const [field, value] of [
    ["frame", "https://example.org/screen.jpg"],
    ["frame", new Blob([new Uint8Array(100)], { type: "image/png" })],
    ["frame", new Blob([new Uint8Array(LIVE_FRAME_LIMIT + 1)], { type: "image/jpeg" })],
    ["language", "constructor"], ["language", "toString"], ["question", "   "],
    ["question", "x".repeat(801)], ["goal", "x".repeat(801)], ["previous", "x".repeat(1201)]
  ]) {
    const form = example();
    form.set(field, value);
    assert.equal(liveInput(form), null, field);
  }
  const malformed = example();
  malformed.set("frame", new Blob([new Uint8Array(30)], { type: "image/jpeg" }));
  assert.equal(await visionPayload(liveInput(malformed)), null);
});

test("Only bounded, labeled targets can produce a marker", () => {
  const instruction = "Open the menu.";
  const target = { x: 840, y: 120, label: "Menu" };
  const parse = (point) => parseLiveStep(JSON.stringify({ instruction, target: point, action: "ignore" }));
  assert.deepEqual(parse(target), { instruction, target });
  for (const invalid of [null, {}, { ...target, x: -1 }, { ...target, y: 1001 }, { ...target, x: "20" }, { ...target, label: " " }]) {
    assert.deepEqual(parse(invalid), { instruction, target: null });
  }
  for (const bad of ["", "null", "invalid", "{}", '{"instruction":"  "}', JSON.stringify({ instruction: "x".repeat(1201) })]) {
    assert.equal(parseLiveStep(bad), null);
  }
});
