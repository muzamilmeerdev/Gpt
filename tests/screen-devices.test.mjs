import { randomBytes } from "node:crypto";
import { issueNumberRoom, resolveNumberRoom, searchTopics, validChoices } from "../src/lib/number-pairing.ts";
import { findScreen } from "../src/lib/find-screen.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScreenQr, parseViewerLink, screenInvite } from "../src/lib/screen-devices.ts";
import { createViewer } from "../src/lib/remote-screen.ts";
import { deviceAudio } from "../src/lib/device-audio.ts";

test("Screen PNG invitations carry one room, expiry and the sharing phone's key fingerprint", async () => {
  const room = randomBytes(16).toString("base64url");
  const phone = await createViewer(room);
  const viewer = await createViewer(room);
  const hash = await crypto.subtle.digest("SHA-256", Buffer.from(phone.publicKey, "base64"));
  const fingerprint = Buffer.from(hash).toString("base64url");
  const expiresAt = Date.now() + 120000;
  const qr = "ZILMIVO:SCREEN:2:" + [room, expiresAt, fingerprint].join(".");
  assert.deepEqual(screenInvite(parseScreenQr(qr)), {room, expiresAt, fingerprint});
  assert.equal(parseScreenQr(qr + "x"), null);
  assert.equal(parseScreenQr(qr.replace(room, "invalid")), null);
  assert.equal(parseScreenQr(qr.replace(String(expiresAt), "0000000000000")), null);
  await assert.rejects(viewer.exchange(viewer.publicKey, fingerprint), /does not match/);
  assert.ok(await viewer.exchange(phone.publicKey, fingerprint));
});

test("Only Zilmivo Screen remote QR codes are accepted, including leading zeroes", () => {
  assert.equal(parseScreenQr("ZILMIVO:SCREEN:1:01234567"), "01234567");
  assert.equal(parseScreenQr("ZILMIVO:SCREEN:1:00000000"), "00000000");
  for (const other of ["01234567", "https://example.org/ZILMIVO:SCREEN:1:01234567",
    "ZILMIVO:VOICE:1:12345678", "ZILMIVO:SCREEN:2:01234567", "ZILMIVO:SCREEN:1:123456",
    "ZILMIVO:SCREEN:1:123456789", "ZILMIVO:SCREEN:1:01234567\n", "ZILMIVO:SCREEN:1:1234 5678"]) {
    assert.equal(parseScreenQr(other), null);
  }
});

test("Only an invitation and three unique choices can open a number match", () => {
  const pin = [randomBytes(16).toString("base64url"), Date.now()+120000, randomBytes(32).toString("base64url")].join(".");
  const digits = "081";
  assert.deepEqual(parseViewerLink(`#screen-join-${pin}/${digits}`), { pin, digits, name:"Android phone" });
  for (const invalid of ["", "01", "000", "0813", "0-1", "081/extra"]) {
    assert.equal(parseViewerLink(`#screen-join-${pin}/${invalid}`), null);
  }
  assert.equal(parseViewerLink("#screen-join-081"), null);
  assert.equal(parseViewerLink("#screen-join-12345678/081"), null);
});

test("Number rooms are short lived, scoped to all three digits and available across a clock boundary", t => {
  const key = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
  t.after(() => { if (key === undefined) delete process.env.ENCRYPTION_KEY; else process.env.ENCRYPTION_KEY = key; });
  const start = 1800000000000 - 100;
  const { room, channel, digits, ticket } = issueNumberRoom(start);
  assert.equal(validChoices(digits), true);
  assert.equal(validChoices("081"), true);
  for (const bad of ["01","011","444","a12","1234",123,null]) assert.equal(validChoices(bad),false);
  assert.ok(searchTopics(digits,start + 120000).includes(channel));
  assert.equal(resolveNumberRoom(digits,ticket,start + 119999),room);
  assert.equal(resolveNumberRoom(digits,ticket,start + 151000),null);
  assert.equal(resolveNumberRoom([...digits].reverse().join(""),ticket,start),null);
  assert.equal(resolveNumberRoom(digits,ticket.slice(0,-1)+"!",start),null);
});

test("Two matching phones cancel number lookup before a room is opened", async t => {
  const socket = globalThis.WebSocket;
  let closed = false;
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() { queueMicrotask(() => this.onopen()); }
    close() { closed = true; }
    send(raw) {
      const { topic, event, payload } = JSON.parse(raw);
      const receive = (event, payload) => queueMicrotask(() => this.onmessage({ data: JSON.stringify({ topic, event, payload }) }));
      if (event === "phx_join") return receive("phx_reply", {status:"ok"});
      const offer = { probe:payload.payload.probe, fingerprint:"a".repeat(43), expiresAt:Date.now()+100000 };
      for (const id of ["a","b"]) receive("broadcast",{event:"found",payload:{...offer,ticket:Date.now()+"."+id.repeat(22)+"."+"b".repeat(43)}});
    }
  };
  t.after(() => { globalThis.WebSocket = socket; });
  t.mock.method(globalThis,"fetch", async url => url === "/api/live/numbers"
    ? Response.json({channels:["test1","test2"]}) : Response.json({url:"wss://example.invalid",publishableKey:"test"}));
  await assert.rejects(findScreen("081",new AbortController().signal),/More than one phone/);
  assert.equal(closed,true);
});

test("A slow phone can answer a later probe without skipping the collision check", async t => {
  const original = globalThis.WebSocket;
  let probes = 0;
  const room = "r".repeat(22);
  const ticket = Date.now() + "." + "t".repeat(22) + "." + "v".repeat(43);
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() { queueMicrotask(() => this.onopen()); }
    close() { this.readyState = 3; }
    send(raw) {
      const { topic, event, payload } = JSON.parse(raw);
      const reply = (event, payload) => queueMicrotask(() => this.onmessage({ data: JSON.stringify({ topic, event, payload }) }));
      if (event === "phx_join") return reply("phx_reply", {status:"ok"});
      if (!topic.endsWith("test1") || ++probes < 4) return;
      reply("broadcast", {event:"found", payload:{ probe:payload.payload.probe, fingerprint:"a".repeat(43),
        expiresAt:Date.now()+100000, ticket }});
    }
  };
  t.after(() => { globalThis.WebSocket = original; });
  t.mock.method(globalThis,"fetch", async (url, options) => {
    if (url !== "/api/live/numbers") return Response.json({url:"wss://example.invalid",publishableKey:"test"});
    if (!JSON.parse(options.body).ticket) return Response.json({channels:["test1","test2"]});
    assert.equal(JSON.parse(options.body).ticket, ticket);
    assert.ok(probes >= 5);
    return Response.json({room});
  });
  assert.equal((await findScreen("081",new AbortController().signal)).room, room);
});

test("Device playback requires a click, ignores duplicate or malformed audio and closes on mute and disconnect", async t => {
  const original = globalThis.AudioContext;
  const requests = [], played = [];
  let closes = 0, player;
  globalThis.AudioContext = class {
    currentTime = 1;
    state = "running";
    async resume() {}
    async close() { closes++; }
    createBuffer(channels, size, rate) {
      const samples = new Float32Array(size);
      return {duration:size/rate, getChannelData:() => samples};
    }
    createBufferSource() {
      return {connect() {}, start(time) { played.push([time,this.buffer.getChannelData(0)[0]]); }};
    }
  };
  t.after(() => { if (original) globalThis.AudioContext = original; else delete globalThis.AudioContext; });
  const channel = { readyState:"open", close() { this.readyState = "closed"; } };
  const end = deviceAudio(channel, value => requests.push(value), state => { player = state; });
  const data = new ArrayBuffer(964);
  new DataView(data).setInt16(4, -16384, true);
  channel.onmessage({data});
  assert.deepEqual(requests, []);
  assert.deepEqual(played, []);
  await player.toggle();
  channel.onmessage({data});
  channel.onmessage({data});
  channel.onmessage({data:new ArrayBuffer(5)});
  assert.deepEqual(played, [[1.06,-0.5]]);
  await player.toggle();
  channel.onmessage({data});
  assert.equal(played.length, 1);
  await player.toggle();
  end();
  assert.equal(closes, 2);
  assert.deepEqual(requests, [true,false,true,false]);
  assert.equal(channel.readyState,"closed");
  assert.equal(player,null);
  assert.equal(channel.onmessage,null);
});
