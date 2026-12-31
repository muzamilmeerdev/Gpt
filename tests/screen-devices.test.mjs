import { randomBytes } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { discoverPhones, parseDeviceLink } from "../src/lib/screen-devices.ts";

test("The device link carries just an 8-digit code and a display label", () => {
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
  const phone = {pin:"01234567",name:"Demo Android"};
  await join(phone,()=>{});
  const match = await found.promise;
  assert.equal(match.pin, phone.pin);
  assert.equal(match.name, phone.name);
  assert.ok(payloads.length && payloads.every(data=>!data.includes(phone.pin)&&!data.includes(phone.name)));
  await new Promise(resolve=>setTimeout(resolve,70));
  assert.deepEqual(other,[]);
});
