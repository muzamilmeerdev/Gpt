import { NextRequest, NextResponse } from "next/server";
import { dbRequest, jsonError, requireUser, supabaseConfig } from "@/lib/supabase";

type ChatRow = { id: string; title: string; temporary: boolean; archived: boolean; created_at: string; updated_at: string };
type MessageRow = { id: string; role: "user" | "assistant"; content: string; attachments: unknown[]; created_at: string; provider: string | null; model: string | null };

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const { id } = await context.params;
    const filter = `id=eq.${encodeURIComponent(id)}&user_id=eq.${auth.user.id}`;
    const chats = await dbRequest<ChatRow[]>(auth.accessToken, "chats", "GET", `select=*&${filter}&limit=1`);
    if (!chats[0]) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    const messages = await dbRequest<MessageRow[]>(auth.accessToken, "messages", "GET", `select=id,role,content,attachments,created_at,provider,model&chat_id=eq.${encodeURIComponent(id)}&user_id=eq.${auth.user.id}&order=created_at.desc&limit=500`);
    return NextResponse.json({ chat: chats[0], messages: messages.reverse() });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const { id } = await context.params;
    const body = await request.json();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 120);
    if (typeof body.archived === "boolean") patch.archived = body.archived;
    if (Object.keys(patch).length === 1) return NextResponse.json({ error: "No changes supplied." }, { status: 400 });
    const rows = await dbRequest<ChatRow[]>(auth.accessToken, "chats", "PATCH", `id=eq.${encodeURIComponent(id)}&user_id=eq.${auth.user.id}&select=*`, patch, "return=representation");
    if (!rows[0]) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    return NextResponse.json({ chat: rows[0] });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const { id } = await context.params;
    const messages = await dbRequest<Array<{ attachments: Array<{ path?: string }> }>>(
      auth.accessToken,
      "messages",
      "GET",
      `select=attachments&chat_id=eq.${encodeURIComponent(id)}&user_id=eq.${auth.user.id}`,
    );
    const paths = messages.flatMap((message) => message.attachments || []).map((file) => file.path).filter((path): path is string => Boolean(path));
    if (paths.length) {
      const { url, anonKey } = supabaseConfig();
      const storageResponse = await fetch(`${url}/storage/v1/object/chat-files`, {
        method: "DELETE",
        headers: { apikey: anonKey, Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: paths }),
      });
      if (!storageResponse.ok) throw new Error(`Could not remove attached files (${storageResponse.status}).`);
    }
    await dbRequest(auth.accessToken, "chats", "DELETE", `id=eq.${encodeURIComponent(id)}&user_id=eq.${auth.user.id}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
