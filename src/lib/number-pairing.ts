import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// Short codes only locate a waiting phone. A separate random room is used for each
// phone, even if two phones happen to draw the same three choices.
const bucket = 180000;
function tag(purpose: string, value: string) {
  const key = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64");
  if (key.length !== 32) throw Error("Number pairing is unavailable.");
  return createHmac("sha256", key).update("screen-number-v1/" + purpose + "/" + value).digest("base64url");
}

export function validChoices(value: unknown): value is string {
  return typeof value === "string" && /^\d{3}$/.test(value) && new Set(value).size === 3;
}

export function searchTopics(digits: string, now = Date.now()) {
  const slot = Math.floor(now / bucket);
  return [slot, slot - 1].map(index => tag("search", index + "/" + digits));
}

export function issueNumberRoom(now = Date.now()) {
  let digits = "";
  while (digits.length < 3) {
    const value = String(randomInt(10));
    if (!digits.includes(value)) digits += value;
  }
  const id = now + "." + randomBytes(16).toString("base64url");
  const ticket = id + "." + tag("ticket", digits + "/" + id);
  return { digits, channel: searchTopics(digits, now)[0], ticket, room: tag("room", ticket).slice(0, 22) };
}

export function resolveNumberRoom(digits: string, ticket: unknown, now = Date.now()) {
  if (!validChoices(digits) || typeof ticket !== "string" || !/^\d{13}\.[\w-]{22}\.[\w-]{43}$/.test(ticket)) return null;
  const [time, salt, signature] = ticket.split(".");
  const age = now - Number(time);
  // Allow for the phone's socket to open. The phone enforces 120 seconds from QR readiness.
  if (age < -3000 || age > 150000) return null;
  const expected = tag("ticket", digits + "/" + time + "." + salt);
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? tag("room", ticket).slice(0, 22) : null;
}
