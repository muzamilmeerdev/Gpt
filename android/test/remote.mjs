import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { createViewer } from "../../src/lib/remote-screen.ts";
import { parseScreenQr, screenInvite } from "../../src/lib/screen-devices.ts";
import jsQR from "jsqr";

// Explicit network integration test with one synthetic payload, no device or screen access.
const wrong = process.argv.includes("--wrong");
const child = spawn(process.argv[2], ["-ea", "-cp", "build/bridge-test;build/screen-libs/*", "app.zilmivo.screen.RemoteTest", ...(wrong ? ["--wrong"] : [])], {stdio:["pipe","pipe","inherit"]});
const errors = [];
let viewer, socket, link, number, topic, invite, nonce = 0;
let ended = false, frames = 0, choices = "", picked = false, mismatch = false;
const send = (event, payload) => socket.send(JSON.stringify({topic,event,ref:String(++nonce),payload}));
const broadcast = (event, payload) => send("broadcast", {type:"broadcast",event,payload});
const compare = async () => {
  if (!number || !link) return;
  assert.equal(link.number, number);
  console.log("Comparison matches. Testing explicit approval.");
  child.stdin.write(number+"\n");
};
const timeout = setTimeout(()=>{child.kill(); socket?.close(); console.error("Timed out");process.exitCode=1},45000);
createInterface({input:child.stdout}).on("line", async line=>{
  if(line==="ENDED"){ ended = true; return; }
  if(line==="WAITING"){ broadcast("control", {packet:await link.seal("ready")}); return; }
  if(line.startsWith("MATCH ")){ number = line.substring(6); await compare();return; }
  if(!line.startsWith("QR ")) return;
  const pixels = new Uint8ClampedArray(Buffer.from(line.substring(3), "base64"));
  const width = Math.sqrt(pixels.length / 4);
  const pin = parseScreenQr(jsQR(pixels, width, width, {inversionAttempts:"dontInvert"})?.data ?? "");
  assert.ok(pin, "The web decoder must read the Android QR");
  console.log("Decoded Android pairing QR.");
  invite = screenInvite(pin);
  assert.ok(invite.fingerprint && invite.expiresAt > Date.now());
  topic = "realtime:zilmivo-v2-"+invite.room;
  viewer = await createViewer(topic);
  socket = new WebSocket(process.env.SUPABASE_URL.replace("https:", "wss:") + "/realtime/v1/websocket?apikey=" + process.env.SUPABASE_ANON_KEY + "&vsn=1.0.0");
  socket.onopen = () => send("phx_join",{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:false}});
  socket.onmessage = async msg => {
    const p=JSON.parse(msg.data);
    if(p.event==="phx_reply") return broadcast("knock",{key:viewer.publicKey});
    if(p.payload.event==="hello"){
      assert.equal(p.payload.payload.numberMatch,true);
      assert.equal(p.payload.payload.to,viewer.publicKey);
      link = await viewer.exchange(p.payload.payload.key,invite.fingerprint);
      await compare();
    }
    if(p.payload.event==="screen"){
      const packet=p.payload.payload.packet;
      const value=new TextDecoder().decode(await link.open(packet));
      if(value.startsWith("choices:")){
        choices=value.slice(8);
        assert.match(choices,/^[0-9]{3}$/);
        assert.equal(new Set(choices).size,3);
        for(const command of ["pick:x","pick:"+choices[1],"pick:"+choices[2]]) {
          broadcast("control",{packet:await link.seal(command)});
        }
        return;
      }
      if(value.startsWith("picked:")){
        assert.equal(picked,false);
        assert.equal(value,"picked:"+choices[1]);
        picked=true;
        child.stdin.end(choices+"\n");
        return;
      }
      if(value==="mismatch"){assert.ok(wrong); mismatch=true;return;}
      if(value==="live"||value==="stop")return;
      assert.ok(picked && !wrong);
      assert.ok(value.length === 172000 && value === "a".repeat(172000));
      await assert.rejects(link.open(packet));
      if (++frames === 1) {
        // An older viewer may request controls. It should receive only the preview,
        // including an immediate refresh when switching back from direct video.
        for (const command of ["app:request", "focus:request", "video", "playing", "fallback"]) {
          broadcast("control", {packet:await link.seal(command)});
        }
        return;
      }
      console.log("View-only preview refreshed after fallback.");
      broadcast("control", {packet:await link.seal("stop")});
    }
  };
});
child.on("exit", async code=>{
  clearTimeout(timeout);
  if (wrong && !mismatch) await new Promise(resolve=>setTimeout(resolve,1500));
  socket?.close();
  if(code!==0 || !ended || !picked || (wrong ? !mismatch || frames!==0 : frames<2)) errors.push("view-only session failed");
  assert.deepEqual(errors,[]);
  console.log(wrong ? "PASS wrong choice ended session without frames" : "PASS matching choice, preview and disconnect");
});
