import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { appName, author } from "@/lib/site";

export const alt = `${appName} by ${author.name}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function ShareImage() {
  const icon = await readFile(join(process.cwd(), "public/icon-512.png"));
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center",
      background: "linear-gradient(120deg, #07192f, #040815 58%, #101539)", color: "white", padding: "0 70px" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 650 }}>
        <div style={{ fontSize: 24, color: "#a2dfff", letterSpacing: 4 }}>CHAT &amp; SCREEN GUIDANCE</div>
        <div style={{ fontSize: 83, fontWeight: 700, letterSpacing: -4, marginTop: 32 }}>{appName}</div>
        <div style={{ fontSize: 31, marginTop: 38, color: "#c1cfee" }}>{`Built by ${author.name}`}</div>
      </div>
      {/* ImageResponse renders this server-side into a PNG. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" width={410} height={410} src={`data:image/png;base64,${icon.toString("base64")}`} style={{ borderRadius: 205 }} />
    </div>, size,
  );
}
