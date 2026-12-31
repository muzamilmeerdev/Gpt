import assert from "node:assert/strict";
import test from "node:test";
import { connectPhone, enablePhoneVoice } from "../src/lib/android-screen.ts";
import { issueVoiceGrant, validVoiceGrant } from "../src/lib/phone-voice.ts";
import { randomBytes } from "node:crypto";

test("Phone authorization expires in ten minutes and is only sent to the local helper", async t => {
  const original = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
  t.after(() => { if (original) process.env.ENCRYPTION_KEY = original; else delete process.env.ENCRYPTION_KEY; });
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now);
  const grant = issueVoiceGrant();
  assert.ok(validVoiceGrant(grant));
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    urls.push(url);
    if (url === "/api/live/link") return Response.json({grant});
    assert.equal(options.headers["X-Zilmivo-Voice"], grant);
    assert.equal(options.headers["X-Zilmivo-Screen"], "12345678");
    assert.equal(options.credentials, "omit");
    return new Response("OK");
  });
  await enablePhoneVoice("12345678", new AbortController().signal);
  assert.deepEqual(urls, ["/api/live/link", "http://127.0.0.1:43187/voice"]);
  clock.mock.mockImplementation(() => now + 600001);
  assert.equal(validVoiceGrant(grant), false);
});

test("Android preview keeps pairing local, draws a frame, then disconnects and clears it", async t => {
  const calls = [];
  const token = "A".repeat(43);
  const original = globalThis.createImageBitmap;
  globalThis.document = { hidden: false };
  t.after(() => { delete globalThis.document; });
  let drawn = 0;
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() { drawn++; } }) };
  globalThis.createImageBitmap = async () => ({ width: 600, height: 900, close() {} });
  t.after(() => { if (original) globalThis.createImageBitmap = original; else delete globalThis.createImageBitmap; });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    calls.push([url, options.headers["X-Zilmivo-Screen"]]);
    if (url.endsWith("/pair")) return new Response(token);
    if (url.endsWith("/frame")) return new Response("example", {headers: {"content-type":"image/jpeg"}});
    return new Response(null, { status: 204 });
  });
  const ready = Promise.withResolvers();
  const session = connectPhone("01234567", canvas, ready.resolve, ready.reject);
  t.after(session.stop);
  await ready.promise;
  assert.equal(drawn, 1);
  assert.equal(session.fresh(), true);
  assert.equal(canvas.width, 600);
  session.stop();
  session.stop();
  assert.equal(canvas.width, 0);
  assert.equal(session.fresh(), false);
  assert.deepEqual(calls, [
    ["http://127.0.0.1:43187/pair", "01234567"], ["http://127.0.0.1:43187/frame", token],
    ["http://127.0.0.1:43187/stop", token],
  ]);
});

test("Invalid phone pairing never starts a preview", async t => {
  const stub = t.mock.method(globalThis, "fetch", async () => new Response(null, {status:403}));
  const result = Promise.withResolvers();
  connectPhone("12345678", {}, result.reject, result.resolve);
  assert.match(await result.promise, /incorrect/);
  assert.equal(stub.mock.callCount(), 1);
});
