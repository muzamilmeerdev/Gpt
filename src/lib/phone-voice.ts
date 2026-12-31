import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// A short-lived permission for one endpoint. It contains no Supabase session or account details.
function signature(id: string) {
  const key = Buffer.from(process.env.ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32) throw new Error("No signing key configured");
  return createHmac("sha256", key).update("zilmivo:voice:v1:" + id).digest("base64url");
}

export function issueVoiceGrant() {
  const id = Date.now() + "." + randomBytes(24).toString("base64url");
  return id + "." + signature(id);
}

export function validVoiceGrant(grant: string) {
  if (!/^\d{13}\.[\w-]{32}\.[\w-]{43}$/.test(grant)) return false;
  const [time, salt, mac] = grant.split(".");
  const age = Date.now() - Number(time);
  return age >= 0 && age <= 600_000 && timingSafeEqual(Buffer.from(mac), Buffer.from(signature(time + "." + salt)));
}
