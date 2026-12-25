import { NextRequest, NextResponse } from "next/server";
import { dbRequest, jsonError, requireUser } from "@/lib/supabase";

type ChatRow = { id: string; title: string; temporary: boolean; archived: boolean; created_at: string; updated_at: string };

export async function GET(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const params = new URLSearchParams({
      select: "id,title,temporary,archived,created_at,updated_at",
      user_id: `eq.${auth.user.id}`,
      order: "updated_at.desc",
      limit: "100",
    });
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const archived = request.nextUrl.searchParams.get("archived") === "true";
    params.set("temporary", "eq.false");
    params.set("archived", `eq.${archived}`);
    if (search) params.set("title", `ilike.*${search.replace(/[%_*(),]/g, "")}*`);
    const chats = await dbRequest<ChatRow[]>(auth.accessToken, "chats", "GET", params.toString());
    return NextResponse.json({ chats });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request);
    if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
    const body = await request.json();
    const chat = {
      user_id: auth.user.id,
      title: typeof body.title === "string" ? body.title.slice(0, 120) : "New chat",
      temporary: body.temporary === true,
    };
    const inserted = await dbRequest<ChatRow[]>(auth.accessToken, "chats", "POST", "select=id,title,temporary,archived,created_at,updated_at", chat, "return=representation");
    return NextResponse.json({ chat: inserted[0] }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
