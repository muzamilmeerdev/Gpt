export type ScreenDevice = { pin: string; name: string; digits: string };
export type ScreenInvite = { room: string; expiresAt: number; fingerprint: string; manual?: boolean };

const inviteFormat = /^([A-Za-z0-9_-]{22})\.(\d{13})\.([A-Za-z0-9_-]{43})$/;

export function screenInvite(value: string): ScreenInvite | null {
  if (/^\d{8}$/.test(value)) return { room: value, expiresAt: 0, fingerprint: "" };
  const parts = inviteFormat.exec(value);
  if (!parts || !Number(parts[2])) return null;
  return { room: parts[1], expiresAt: Number(parts[2]), fingerprint: parts[3] };
}

// Only accept the Android companion's remote pairing format. Never open scanned links.
export function parseScreenQr(text: string): string | null {
  const prefix = "ZILMIVO:SCREEN:2:";
  if (text.startsWith(prefix)) {
    const value = text.slice(prefix.length);
    return screenInvite(value)?.fingerprint ? value : null;
  }
  return /^ZILMIVO:SCREEN:1:([0-9]{8})$/.exec(text)?.[1] ?? null;
}

// An invitation link contains the full QR session and the three choices.
export function parseViewerLink(hash: string): ScreenDevice | null {
  const match = /^#screen-join-([^/]{80})\/(\d{3})$/.exec(hash);
  if (!match || !screenInvite(match[1])?.fingerprint || new Set(match[2]).size !== 3) return null;
  return { pin: match[1], name: "Android phone", digits: match[2] };
}
