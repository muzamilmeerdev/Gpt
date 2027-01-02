import { randomBytes } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { discoverPhones, parseDeviceLink, parseScreenQr, parseViewerLink, screenInvite } from "../src/lib/screen-devices.ts";
import { createViewer } from "../src/lib/remote-screen.ts";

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
  assert.deepEqual(parseDeviceLink(`#screen-device-${pin}/${digits}/Test%20Phone`), { pin, digits, name:"Test Phone" });
  for (const invalid of ["", "01", "000", "0813", "0-1", "081/extra"]) {
    assert.equal(parseViewerLink(`#screen-join-${pin}/${invalid}`), null);
    assert.equal(parseDeviceLink(`#screen-device-${pin}/${invalid}/Test`), null);
  }
  assert.equal(parseViewerLink("#screen-join-081"), null);
  assert.equal(parseViewerLink("#screen-join-12345678/081"), null);
  assert.equal(parseDeviceLink(`#screen-join-${pin}/081`), null);
});

test("Legacy device links still accept an 8-digit code and a display label", () => {
  assert.deepEqual(parseDeviceLink("#screen-device-01234567/Example%20Phone"), { pin:"01234567", name:"Example Phone" });
  assert.equal(parseDeviceLink("#screen-device-01234567/%ZZ"), null);
  assert.equal(parseDeviceLink("#screen-device-123/Phone"), null);
  assert.equal(parseDeviceLink("#screen-voice-12345678"), null);
});

test("Only another device with the same account keys sees an encrypted announcement", { timeout:5000 }, async t => {
  const sockets = [];
  const keys = [0,1,2].map(() => randomBytes(32).toString("base64"));
  let account = keys;
  const payloads = [];
  const socket = globalThis.WebSocket;
  class Room {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      sockets.push(this);
      queueMicrotask(() => this.onopen());
    }
    send(data) {
      const msg = JSON.parse(data);
      if (msg.event === "phx_join") {
        const reply = { ...msg, event:"phx_reply", payload:{status:"ok"} };
        queueMicrotask(() => this.onmessage({data:JSON.stringify(reply)}));
      } else if (msg.event === "broadcast") {
        payloads.push(data);
        for (const client of sockets) if (client !== this) void client.onmessage({data});
      }
    }
    close() { this.readyState = 3; }
  }
  globalThis.WebSocket = Room;
  t.after(() => { globalThis.WebSocket = socket; });
  t.mock.method(globalThis,"fetch",async url=>url === "/api/live/devices"
    ? Response.json({topic:"test",keys:account,now:Date.now()})
    : Response.json({url:"wss://demo.invalid",publishableKey:"demo"}));
  async function join(phone, update) {
    const ready = Promise.withResolvers();
    const stop = discoverPhones(phone,update, state=>state==="online"?ready.resolve():ready.reject(Error(state)));
    t.after(stop);
    await ready.promise;
  }
  const found = Promise.withResolvers();
  const other = [];
  account = keys.map(() => randomBytes(32).toString("base64"));
  await join(null, list=>other.push(...list));
  account = [keys[1], keys[0], keys[2]];
  await join(null,list=>{ if (list.length) found.resolve(list[0]); });
  account = keys;
  const phone = {pin:[randomBytes(16).toString("base64url"), Date.now()+120000, randomBytes(32).toString("base64url")].join("."),name:"Demo Android", digits:"027"};
  await join(phone,()=>{});
  const match = await found.promise;
  assert.equal(match.pin, phone.pin);
  assert.equal(match.name, phone.name);
  assert.equal(match.digits, phone.digits);
  assert.ok(payloads.length && payloads.every(data=>!data.includes(phone.pin)&&!data.includes(phone.name)));
  await new Promise(resolve=>setTimeout(resolve,70));
  assert.deepEqual(other,[]);
});
