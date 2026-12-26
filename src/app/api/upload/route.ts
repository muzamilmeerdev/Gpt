import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireUser, supabaseConfig } from "@/lib/supabase";

const MAX_BYTES = 10 * 1024 * 1024;

async function documentText(ext: string, buffer: Buffer) {
  if (ext === ".txt") return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  if (ext === ".docx") {
    const { default: mammoth } = await import("mammoth");
    return (await mammoth.extractRawText({ buffer })).value;
  }
  // Load PDF.js only after authentication and signature checks. Use its bundled
  // worker so that extraction never depends on the host's working directory.
  const { PDFParse } = await import("pdf-parse");
  const { getData } = await import("pdf-parse/worker");
  PDFParse.setWorker(getData());
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
}

function hasExpectedSignature(ext: string, b: Buffer) {
  if (ext === ".pdf") return b.subarray(0, 5).toString() === "%PDF-";
  if (ext === ".docx") return b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (ext === ".png") return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === ".jpg" || ext === ".jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === ".gif") return ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString());
  if (ext === ".webp") return b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";
  if (ext === ".txt") return !b.includes(0);
  return false;
}
const allowed: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".txt": ["text/plain"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".webp": ["image/webp"],
  ".gif": ["image/gif"],
};

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
    if (!file.size || file.size > MAX_BYTES) return NextResponse.json({ error: "Files must be between 1 byte and 10 MB." }, { status: 413 });

    const ext = `.${file.name.split(".").pop()?.toLowerCase() || ""}`;
    if (!allowed[ext]?.includes(file.type)) return NextResponse.json({ error: "Supported formats: PDF, DOCX, TXT, PNG, JPEG, WebP, and GIF." }, { status: 415 });

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasExpectedSignature(ext, buffer)) {
      return NextResponse.json({ error: "The file content does not match its file type." }, { status: 400 });
    }

    let text = "";
    if ([".pdf", ".docx", ".txt"].includes(ext)) {
      try {
        text = (await documentText(ext, buffer)).trim().slice(0, 100_000);
      } catch (error) {
        console.error("Document extraction failed", ext, error instanceof Error ? error.name : "unknown");
        return NextResponse.json({ error: "Could not read this document. Try an unlocked file or a plain text copy." }, { status: 422 });
      }
      if (!text) {
        return NextResponse.json({ error: "No readable text was found in this document." }, { status: 422 });
      }
    }

    const name = file.name.replace(/[^\w.-]/g, "_").slice(-100) || `upload${ext}`;
    const temporary = form.get("temporary") === "true";
    if (temporary) {
      return NextResponse.json({
        attachment: {
          name: file.name,
          type: file.type,
          path: `temporary/${randomUUID()}`,
          text,
          data: file.type.startsWith("image/") ? `data:${file.type};base64,${buffer.toString("base64")}` : undefined,
          size: file.size,
        },
      }, { status: 201 });
    }
    const path = `${auth.user.id}/${randomUUID()}-${name}`;
    const { url, anonKey } = supabaseConfig();
    const stored = await fetch(`${url}/storage/v1/object/chat-files/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": file.type,
        "x-upsert": "false",
      },
      body: buffer,
      cache: "no-store",
    });
    if (!stored.ok) throw new Error(`File storage failed (${stored.status}): ${(await stored.text()).slice(0, 400)}`);

    return NextResponse.json({
      attachment: { name: file.name, type: file.type, path, text, size: file.size },
    }, { status: 201 });
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const { path } = await request.json();
    if (typeof path !== "string" || !path.startsWith(`${auth.user.id}/`) || path.includes("..")) {
      return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
    }
    const { url, anonKey } = supabaseConfig();
    const response = await fetch(`${url}/storage/v1/object/chat-files`, {
      method: "DELETE",
      headers: { apikey: anonKey, Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [path] }),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`File deletion failed (${response.status}).`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
