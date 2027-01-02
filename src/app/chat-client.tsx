"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github.css";
import { AppLinks, Credit } from "./app-tools";
import { LiveGuide, ScreenIcon } from "./live-guide";
import { ScreenUpdateNotice } from "./screen-update";
import { parseDeviceLink, parseViewerLink, type ScreenDevice } from "@/lib/screen-devices";
import { speechRecognition, type Recognition } from "./speech";
import { appName, screenName } from "@/lib/site";
import { GROQ_MODEL } from "@/lib/ai-models";
import { WEB_QUERY_LIMIT } from "@/lib/web-search";

type Attachment = { name: string; type: string; path: string; text?: string; data?: string; size?: number };
type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
};

type Conversation = {
  id: string;
  title: string;
  messages: Message[];
  temporary?: boolean;
  archived?: boolean;
};

type User = { id: string; name: string; email: string };
type Provider = "openai" | "anthropic" | "google" | "groq" | "custom";
type UploadedAttachment = Attachment & { size: number };
const noMessages: Message[] = [];

const Icon = ({ name, size = 20 }: { name: string; size?: number }) => {
  const paths: Record<string, React.ReactNode> = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    chat: <><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" /></>,
    folder: <><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    code: <><path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" /></>,
    more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
    send: <path d="M12 20V4m-7 7 7-7 7 7" strokeWidth="2.3" />,
    panel: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></>,
    temporary: <><path strokeDasharray="3 3" d="M4 16a9 9 0 1 1 4 4L3 21z" /><path d="M12 8v4l2.5 1.5" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
    moon: <path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z" />,
    idea: <path d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4" />,
    book: <><path d="M12 6c-2-2-7-2-10-1v14c3-1 8-1 10 1 2-2 7-2 10-1V5c-3-1-8-1-10 1Zm0 0v14" /></>,
    sound: <><path d="M11 4 6 9H3v6h3l5 5V4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></>,
    refresh: <path d="m3 4 0 6h6M3.5 10a9 9 0 1 1 2 8" />,
    attach: <><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></>,
    mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
    thumb: <><path d="M7 10v12H3V10zM7 19c3 3 6 3 9 3h2a2 2 0 0 0 2-2l2-7a2 2 0 0 0-2-2h-6l1-5a2 2 0 0 0-2-2l-6 15z" /></>,
    chevron: <><path d="m9 18 6-6-6-6" /></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
};

const suggestedPrompts = [
  { icon: "edit", title: "Help me write", text: "Help me write " },
  { icon: "code", title: "Code", text: "Help me build " },
  { icon: "idea", title: "Brainstorm", text: "Brainstorm ideas for " },
  { icon: "book", title: "Learn", text: "Explain this step by step: " },
];

async function consumeResponse(response: Response, onUpdate: (content: string) => void) {
  if (!response.body) throw new Error("The server returned an empty response stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as { type: string; text?: string; error?: string };
      if (event.type === "token" && event.text) {
        answer += event.text;
        onUpdate(answer);
      }
      if (event.type === "error") throw new Error(event.error || "The response stream failed.");
    }
    if (done) break;
  }
  return answer;
}

export default function ChatClient({ children }: { children: React.ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [profileName, setProfileName] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup" | "forgot">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => typeof window === "undefined" || !window.matchMedia("(max-width: 900px)").matches);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copyNotice, setCopyNotice] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [dark, setDark] = useState(() => typeof window !== "undefined" && localStorage.getItem("chatgpt-clone-theme") === "dark");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [provider, setProvider] = useState<Provider>("openai");
  const [apiKey, setApiKey] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [preferSharedGroq, setPreferSharedGroq] = useState(false);
  const [hostedModel, setHostedModel] = useState<string | null>(null);
  const [hostedProvider, setHostedProvider] = useState<Provider | null>(null);
  const [model, setModel] = useState("gpt-4o-mini");
  const [endpoint, setEndpoint] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [liveOpen, setLiveOpen] = useState<false | "guide" | "connect">(false);
  const [voiceLink, setVoiceLink] = useState("");
  const [deviceLink, setDeviceLink] = useState<ScreenDevice | null>(null);
  const [viewerLink, setViewerLink] = useState<ScreenDevice | null>(null);
  const pendingScreenLink = useRef("");
  const [speaking, setSpeaking] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [usage, setUsage] = useState({ requests: 0, promptTokens: 0, completionTokens: 0 });
  const [chatMenuId, setChatMenuId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const followReply = useRef(true);
  const pending = useRef(false);

  const userId = user?.id;
  const includedModel = hostedProvider === provider && hostedModel === model;
  const canChooseSharedGroq = includedModel && provider === "groq" && hasApiKey;
  const active = conversations.find((item) => item.id === activeId);
  const messages = active?.messages ?? noMessages;
  const canSearchWeb = hostedProvider === "groq";

  useEffect(() => {
    function openPhoneLink() {
      const url = new URL(window.location.href);
      const voice = /^#screen-voice-(\d{8})$/.exec(url.hash);
      const device = parseDeviceLink(url.hash);
      const viewer = parseViewerLink(url.hash);
      const connect = url.hash === "#connect" || !!viewer;
      if (!voice && !device && !connect) return;
      pendingScreenLink.current = viewer || device?.digits ? url.hash : "";
      url.hash = "";
      window.history.replaceState(window.history.state, "", url);
      setVoiceLink(voice?.[1] ?? "");
      setDeviceLink(device);
      setViewerLink(viewer);
      setLiveOpen(connect ? "connect" : "guide");
    }
    window.addEventListener("hashchange", openPhoneLink);
    fetch("/api/auth/me")
      .then((response) => response.json())
      .then((data) => {
        setUser(data.user);
        if (data.user) setProfileName(data.user.name);
      })
      .catch(() => setUser(null))
      .finally(() => {
        // Only carry a pending invitation across a sign-in redirect in this tab.
        try {
          const saved = sessionStorage.getItem("screen-invite");
          sessionStorage.removeItem("screen-invite");
          if (!location.hash && saved && (parseViewerLink(saved) || parseDeviceLink(saved)?.digits)) {
            window.history.replaceState(window.history.state, "", saved);
          }
        } catch { /* Storage is optional. The original link can be opened again. */ }
        openPhoneLink();
        const url = new URL(window.location.href);
        const result = url.searchParams.get("google");
        if (result) {
          if (result === "cancelled") setAuthNotice("Google sign-in was cancelled.");
          if (result === "unverified") setAuthError("Choose a Google account with a verified email address.");
          if (result === "unavailable") setAuthError("Google sign-in is unavailable. Please use email instead.");
          if (result === "failed") setAuthError("Google sign-in could not be completed. Please try again.");
          url.searchParams.delete("google");
          window.history.replaceState(window.history.state, "", url);
        }
        setAuthLoading(false);
      });
    localStorage.removeItem("openchat-settings");
    localStorage.removeItem("chatgpt-clone-conversations");
    return () => window.removeEventListener("hashchange", openPhoneLink);
  }, []);

  useEffect(() => {
    if (user || authLoading) return;
    const controller = new AbortController();
    fetch("/api/auth/google", { signal: controller.signal })
      .then((response) => response.json())
      .then((data) => setGoogleEnabled(data.enabled === true))
      .catch(() => {
        if (!controller.signal.aborted) setGoogleEnabled(false);
      });
    return () => controller.abort();
  }, [user, authLoading]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("chatgpt-clone-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    if (followReply.current) messagesEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, loading]);

  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + "px";
  }, [input, userId]);

  const loadChat = async (id: string) => {
    followReply.current = true;
    setWebSearch(false);
    setActiveId(id);
    if (id.startsWith("temp-")) return;
    const response = await fetch(`/api/chats/${id}`);
    if (!response.ok) return;
    const data = await response.json();
    setConversations((items) => items.map((chat) =>
      chat.id === id ? { ...data.chat, messages: data.messages } : chat,
    ));
  };

  const loadChats = async (search = "") => {
    const params = new URLSearchParams({ archived: String(showArchived) });
    if (search.trim()) params.set("search", search.trim());
    const response = await fetch(`/api/chats?${params}`);
    if (!response.ok) return;
    const data = await response.json();
    const chats = (data.chats || []).map((chat: Omit<Conversation, "messages">) => ({ ...chat, messages: [] }));
    setConversations((existing) => {
      const temporary = existing.filter((chat) => chat.temporary);
      return [...temporary, ...chats.map((chat: Conversation) => ({
        ...chat,
        messages: existing.find((item) => item.id === chat.id)?.messages || [],
      }))];
    });
  };

  const loadUsage = async () => {
    const response = await fetch("/api/usage");
    if (response.ok) setUsage((await response.json()).usage);
  };

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void Promise.all([
      fetch(`/api/chats?archived=${showArchived}`).then((response) => response.json()),
      fetch("/api/settings").then((response) => response.json()),
      fetch("/api/usage").then((response) => response.json()),
    ]).then(([chatData, settingsData, usageData]) => {
      if (cancelled) return;
      const chats = (chatData.chats || []).map((chat: Omit<Conversation, "messages">) => ({ ...chat, messages: [] }));
      setConversations((existing) => [...chats.map((chat: Conversation) => ({ ...chat, messages: existing.find((item) => item.id === chat.id)?.messages ?? [] })), ...existing.filter((item) => item.temporary)]);
      const saved = settingsData.settings;
      setHostedModel(settingsData.hostedModel ?? null);
      setHostedProvider(settingsData.hostedProvider ?? null);
      if (saved) {
        setProvider(saved.provider);
        setModel(saved.model);
        setEndpoint(saved.endpoint || "");
        setTemperature(saved.temperature);
        setMaxTokens(saved.maxTokens);
        setHasApiKey(saved.hasApiKey);
      }
      if (usageData.usage) setUsage(usageData.usage);
    }).catch(() => {
      if (!cancelled) setSettingsError("Could not load account data. Check your Supabase setup and connection.");
    });
    return () => { cancelled = true; };
  }, [userId, showArchived]);

  useEffect(() => {
    if (!user) return;
    const refresh = setInterval(() => {
      void fetch("/api/auth/me").then((response) => response.json()).then((data) => {
        if (data.user) setUser((current) => current?.id === data.user.id ? current : data.user);
        else {
          abortControllerRef.current?.abort();
          setConversations([]);
          setActiveId(null);
          setLiveOpen(false);
          setVoiceLink("");
          setDeviceLink(null);
          setViewerLink(null);
          setWebSearch(false);
          setInput("");
          setAttachments([]);
          setApiKey("");
          setHasApiKey(false);
          setProfileName("");
          setSettingsOpen(false);
          setProvider("openai");
          setModel("gpt-4o-mini");
          setEndpoint("");
          setTemperature(0.7);
          setMaxTokens(2048);
          setUsage({ requests: 0, promptTokens: 0, completionTokens: 0 });
          setUser(null);
        }
      });
    }, 45 * 60 * 1000);
    return () => clearInterval(refresh);
  }, [user]);

  useEffect(() => {
    if (!user || (!searchOpen && !searchQuery && !showArchived)) return;
    const timeout = setTimeout(() => {
      const params = new URLSearchParams({ archived: String(showArchived) });
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      void fetch(`/api/chats?${params}`).then((response) => response.json()).then((data) => {
        const chats = (data.chats || []).map((chat: Omit<Conversation, "messages">) => ({ ...chat, messages: [] }));
        setConversations((existing) => chats.map((chat: Conversation) => ({
          ...chat,
          messages: existing.find((item) => item.id === chat.id)?.messages || [],
        })).concat(existing.filter((item) => item.temporary && !showArchived)));
      });
    }, 250);
    return () => clearTimeout(timeout);
  }, [searchOpen, searchQuery, showArchived, user]);

  useEffect(() => {
    if (!copyNotice) return;
    const timer = setTimeout(() => setCopyNotice(""), 2200);
    return () => clearTimeout(timer);
  }, [copyNotice]);

  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 900px)");
    const resize = () => setSidebarOpen(!narrow.matches);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (settingsOpen) setSettingsOpen(false);
      else if (chatMenuId) setChatMenuId(null);
      else if (narrow.matches) setSidebarOpen(false);
    };
    narrow.addEventListener("change", resize);
    window.addEventListener("keydown", escape);
    return () => {
      narrow.removeEventListener("change", resize);
      window.removeEventListener("keydown", escape);
    };
  }, [chatMenuId, settingsOpen]);

  function switchMode(mode: typeof authMode) {
    setAuthMode(mode);
    setShowPassword(false);
    setAuthPassword("");
    setAuthError("");
    setAuthNotice("");
  }

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    if (authLoading || submitting) return;
    setSubmitting(true);
    setAuthError("");
    setAuthNotice("");
    try {
      if (authMode === "forgot") {
        const response = await fetch("/api/auth/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: authEmail }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to send the reset email.");
        setAuthNotice("If an account exists for that email, a password reset link has been sent.");
        return;
      }
      const response = await fetch(`/api/auth/${authMode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: authName,
          email: authEmail,
          password: authPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to continue.");
      setAuthPassword("");
      setShowPassword(false);
      if (data.confirmationRequired) {
        setAuthNotice("Check your email to confirm your account, then log in.");
      } else {
        setUser(data.user);
        setProfileName(data.user.name);
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Unable to continue.");
    } finally {
      setSubmitting(false);
    }
  };

  const logout = async () => {
    if (uploading) { setSettingsError("Please wait for the upload to finish before logging out."); return; }
    if (!await discardDraft(true)) return;
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) { setSettingsError("Logout failed. Please try again."); return; }
    setLiveOpen(false);
    setDeviceLink(null);
    setViewerLink(null);
    pendingScreenLink.current = "";
    abortControllerRef.current?.abort();
    recognitionRef.current?.stop();
    window.speechSynthesis.cancel();
    setConversations([]);
    setActiveId(null);
    setInput("");
    setAttachments([]);
    setApiKey("");
    setHasApiKey(false);
    setAuthPassword("");
    setAuthEmail("");
    setAuthName("");
    setProfileName("");
    setProvider("openai");
    setModel("gpt-4o-mini");
    setEndpoint("");
    setTemperature(0.7);
    setMaxTokens(2048);
    setUsage({ requests: 0, promptTokens: 0, completionTokens: 0 });
    setSettingsOpen(false);
    setSettingsError("");
    setSearchOpen(false);
    setSearchQuery("");
    setShowArchived(false);
    setWebSearch(false);
    setVoiceActive(false);
    setSpeaking(false);
    setUser(null);
  };

  const saveProfile = async () => {
    const response = await fetch("/api/account", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: profileName }),
    });
    const data = await response.json();
    if (!response.ok) {
      setSettingsError(data.error || "Profile could not be updated.");
      return;
    }
    setUser(data.user);
    setSettingsError("");
  };

  const openSettings = () => {
    setPreferSharedGroq(localStorage.getItem(`shared-groq-${userId}`) === "true");
    setSettingsOpen(true);
  };

  const saveSettings = async () => {
    setSettingsLoading(true);
    setSettingsError("");
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          endpoint,
          apiKey,
          temperature,
          maxTokens,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save settings.");
      const useShared = canChooseSharedGroq && preferSharedGroq && !apiKey.trim() && data.hasApiKey;
      if (useShared) localStorage.setItem(`shared-groq-${userId}`, "true");
      else localStorage.removeItem(`shared-groq-${userId}`);
      setHasApiKey(data.hasApiKey);
      setApiKey("");
      setSettingsOpen(false);
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Could not save settings.");
    } finally {
      setSettingsLoading(false);
    }
  };

  const changeProvider = (nextProvider: Provider) => {
    if (nextProvider !== provider) {
      setHasApiKey(false);
      setApiKey("");
    }
    setProvider(nextProvider);
    setModel({
      openai: "gpt-4o-mini",
      anthropic: "claude-sonnet-4-20250514",
      google: "gemini-2.5-flash",
      groq: GROQ_MODEL,
      custom: "your-model-id",
    }[nextProvider]);
  };

  const discardDraft = async (allowWhileLoading = false) => {
    if (uploading || ((pending.current || loading) && !allowWhileLoading)) { setSettingsError("Please finish or stop the current operation first."); return false; }
    if (!input.trim() && !attachments.length) return true;
    if (!window.confirm("Discard the current draft and its unsent attachments?")) return false;
    const storedFiles = attachments.filter((file) => !file.path.startsWith("temporary/"));
    setAttachments([]);
    setInput("");
    await Promise.allSettled(storedFiles.map((file) => fetch("/api/upload", {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: file.path }),
    })));
    return true;
  };

  const switchChat = async (id: string) => {
    if (id !== activeId) {
      if (!await discardDraft()) return;
      await loadChat(id);
    }
    if (window.matchMedia("(max-width: 900px)").matches) setSidebarOpen(false);
  };

  const createConversation = async (temporary = false) => {
    if (temporary) {
      const chat = { id: `temp-${crypto.randomUUID()}`, title: "Temporary chat", messages: [], temporary: true };
      setConversations((items) => [chat, ...items]);
      setActiveId(chat.id);
      setInput("");
      return chat;
    }
    const response = await fetch("/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "New chat" }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not create chat.");
    const chat: Conversation = { ...data.chat, messages: [] };
    setConversations((items) => [chat, ...items]);
    setActiveId(chat.id);
    setInput("");
    return chat;
  };

  const startNewChat = async (temporary = false) => {
    if (!await discardDraft()) return;
    setChatMenuId(null);
    setSettingsError("");
    setWebSearch(false);
    setSearchQuery("");
    setSearchOpen(false);
    setShowArchived(false);
    if (temporary) await createConversation(true);
    else setActiveId(null);
    if (window.matchMedia("(max-width: 900px)").matches) setSidebarOpen(false);
    else inputRef.current?.focus();
  };

  const sendMessage = async (text = input, regenerate = false) => {
    const typedContent = text.trim();
    if ((!typedContent && !attachments.length && !regenerate) || pending.current || loading || uploading) return;
    const search = !regenerate && webSearch && canSearchWeb;
    if (search && (attachments.length || typedContent.length > WEB_QUERY_LIMIT)) {
      setSettingsError("Web search takes up to 2,000 characters and no attachments.");
      return;
    }
    pending.current = true;
    followReply.current = true;
    const content = typedContent || "Please analyze the attached file.";

    let conversation = conversations.find((item) => item.id === activeId);
    if (!conversation) {
      try { conversation = await createConversation(); }
      catch (error) {
        pending.current = false;
        setSettingsError(error instanceof Error ? error.message : "Could not create chat.");
        return;
      }
    }
    const chatId = conversation.id;
    const isTemporary = Boolean(conversation.temporary);
    const messageAttachments = regenerate ? [] : attachments;
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content,
      attachments: messageAttachments,
    };
    const previousMessages = conversation.messages || [];
    const baseMessages = regenerate && previousMessages.at(-1)?.role === "assistant"
      ? previousMessages.slice(0, -1)
      : previousMessages;
    const nextMessages = regenerate ? baseMessages : [...baseMessages, userMessage];
    setConversations((items) => items.map((item) =>
      item.id === chatId
        ? { ...item, title: item.title === "New chat" ? content.slice(0, 80) || "Attached file" : item.title, messages: [...nextMessages, { id: "streaming", role: "assistant", content: "" }] }
        : item,
    ));
    if (!regenerate) {
      setInput("");
      setAttachments([]);
      setWebSearch(false);
    }
    setSearchingWeb(search);
    setLoading(true);
    setSettingsError("");
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          chatId: isTemporary ? undefined : chatId,
          useSharedGroq: canChooseSharedGroq && localStorage.getItem(`shared-groq-${userId}`) === "true",
          temporary: isTemporary,
          webSearch: search,
          message: regenerate ? undefined : content,
          attachments: messageAttachments,
          history: isTemporary && !search ? (regenerate ? baseMessages : previousMessages) : undefined,
          regenerate,
        }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        if (response.status === 413) throw new Error(errorData?.error || "This message is too large. Try a smaller attachment or start a new conversation.");
        throw new Error(errorData?.error || "The AI provider request failed.");
      }
      await consumeResponse(response, (answer) => {
        setConversations((items) => items.map((item) =>
          item.id === chatId
            ? { ...item, messages: item.messages.map((message) => message.id === "streaming" ? { ...message, content: answer } : message) }
            : item,
        ));
      });
      setConversations((items) => items.map((item) =>
        item.id === chatId
          ? { ...item, messages: item.messages.map((message) => message.id === "streaming" ? { ...message, id: crypto.randomUUID() } : message) }
          : item,
      ));
      if (!isTemporary) await loadChats(searchQuery);
      void loadUsage();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setConversations((items) => items.map((item) =>
          item.id === chatId
            ? { ...item, messages: item.messages.map((entry) => entry.id === "streaming" ? { ...entry, id: crypto.randomUUID(), content: entry.content || "Response stopped." } : entry) }
            : item,
        ));
        return;
      }
      const message = error instanceof Error ? error.message : "The chat request failed.";
      if (regenerate) {
        setSettingsError(message);
        setConversations((items) => items.map((item) => item.id === chatId ? { ...item, messages: previousMessages } : item));
        return;
      }
      setConversations((items) => items.map((item) =>
        item.id === chatId
          ? { ...item, messages: item.messages.map((entry) => entry.id === "streaming" ? { ...entry, id: crypto.randomUUID(), content: `Error: ${message}` } : entry) }
          : item,
      ));
    } finally {
      pending.current = false;
      setSearchingWeb(false);
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  const deleteConversation = async (id: string) => {
    if (loading || uploading) { setSettingsError("Finish the current operation before deleting a chat."); return; }
    if (!window.confirm("Delete this conversation and its attached files?")) return;
    if (id === activeId && !await discardDraft()) return;
    if (!id.startsWith("temp-")) {
      const response = await fetch(`/api/chats/${id}`, { method: "DELETE" });
      if (!response.ok) { setSettingsError("Could not delete this conversation. Please try again."); return; }
    }
    setConversations((items) => {
      const next = items.filter((item) => item.id !== id);
      if (activeId === id) setActiveId(null);
      return next;
    });
  };

  const renameConversation = async (chat: Conversation) => {
    const title = window.prompt("Rename conversation", chat.title);
    if (!title?.trim()) return;
    const response = await fetch(`/api/chats/${chat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!response.ok) return;
    setConversations((items) => items.map((item) => item.id === chat.id ? { ...item, title: title.trim() } : item));
  };

  const toggleArchive = async (chat: Conversation) => {
    const archived = !chat.archived;
    const response = await fetch(`/api/chats/${chat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived }),
    });
    if (response.ok) await loadChats(searchQuery);
  };

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    if (provider === "groq" && model === GROQ_MODEL && Array.from(files).some(file => file.type.startsWith("image/"))) {
      setSettingsError("GPT-OSS reads text, PDF and DOCX files. For images, select a vision model in Settings.");
      return;
    }
    if (files.length + attachments.length > 8) { setSettingsError("Attach up to 8 files per message."); return; }
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append("file", file);
        form.append("temporary", String(Boolean(active?.temporary)));
        const response = await fetch("/api/upload", { method: "POST", body: form });
        const data = await response.json().catch(() => null);
        if (response.status === 413) throw new Error(data?.error || "Upload too large for this server. Try a file under 4 MB.");
        if (!response.ok || !data?.attachment) throw new Error(data?.error || `Could not upload ${file.name}. Please try again.`);
        setAttachments((items) => [...items, data.attachment]);
      }
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const toggleVoiceInput = () => {
    if (voiceActive) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognition = speechRecognition();
    if (!SpeechRecognition) {
      setSettingsError("Speech recognition is not supported in this browser. Try Chrome or Edge.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0].transcript).join("");
      setInput(transcript);
    };
    recognition.onerror = () => setVoiceActive(false);
    recognition.onend = () => {
      setVoiceActive(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    recognition.start();
    setVoiceActive(true);
  };

  const speakMessage = (content: string) => {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  if (!user) {
    return (
      <main className="auth-page openchat-home">
        {!authLoading && !viewerLink && !deviceLink?.digits && <ScreenUpdateNotice entry={deviceLink || voiceLink ? "pairing" : "home"} />}
        {children}
        <section className="auth-card" aria-labelledby="auth-heading" aria-busy={authLoading}>
          <h2 id="auth-heading">{authMode === "login" ? "Welcome back" : authMode === "signup" ? "Create your account" : "Reset your password"}</h2>
          <p>{authMode === "login" ? viewerLink ? "Sign in to choose a number and request the phone’s screen." : deviceLink?.digits ? "Sign in with the same account as your other device to show this phone." : "Ask AI about a PDF, debug code or get help with what’s on your screen. Log in to start." : authMode === "signup" ? "Your chats sync securely to your account" : "We’ll email you a secure reset link"}</p>
          {googleEnabled && authMode !== "forgot" && (
            <>
              <form method="post" action="/api/auth/google" onSubmit={() => {
                try {
                  if (pendingScreenLink.current) sessionStorage.setItem("screen-invite", pendingScreenLink.current);
                } catch { /* The user can reopen the invitation after signing in. */ }
              }}>
                <button type="submit" className="google-sign-in" disabled={authLoading || submitting}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65Z" />
                    <path fill="#FBBC05" d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.92 7.52 2.56 10.78Z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
                  </svg>
                  Continue with Google
                </button>
              </form>
              <div className="auth-divider">or</div>
            </>
          )}
          <form onSubmit={submitAuth}>
            {authMode === "signup" && (
              <label>
                Name
                <input value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Your name" autoComplete="name" required maxLength={80} />
              </label>
            )}
            <label>
              Email
              <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
            </label>
            {authMode !== "forgot" && (
              <div className="login-password">
                <label htmlFor="account-password">Password</label>
                <input id="account-password" type={showPassword ? "text" : "password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="At least 8 characters" autoComplete={authMode === "login" ? "current-password" : "new-password"} minLength={authMode === "signup" ? 8 : undefined} required />
                <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
              </div>
            )}
            {authError && <div className="auth-error" role="alert">{authError}</div>}
            {authNotice && <div className="auth-notice" role="status">{authNotice}</div>}
            <button className="auth-submit" type="submit" disabled={authLoading || submitting}>{submitting ? "Please wait…" : authMode === "login" ? "Continue" : authMode === "signup" ? "Create account" : "Send reset link"}</button>
          </form>
          {authMode === "login" && <button className="auth-switch" disabled={submitting} onClick={() => switchMode("forgot")}>Forgot password?</button>}
          <button className="auth-switch" disabled={submitting} onClick={() => switchMode(authMode === "login" ? "signup" : "login")}>
            {authMode === "login" ? "Create an account" : "Back to log in"}
          </button>
          <AppLinks />
        </section>
      </main>
    );
  }

  return (
    <main className={`chat-shell${loading ? " is-replying" : ""}`}>
      {!authLoading && !liveOpen && <ScreenUpdateNotice entry="home" />}
      {sidebarOpen && <button className="sidebar-shade" aria-label="Dismiss sidebar" onClick={() => setSidebarOpen(false)} />}
      <aside inert={!sidebarOpen} className={`sidebar ${sidebarOpen ? "sidebar-open" : "sidebar-collapsed"}`}>
        <div className="sidebar-head">
          <button className="sidebar-brand" aria-label={`${appName} settings`} onClick={openSettings}>
            <span className="app-mark" aria-hidden="true" />{appName}
          </button>
          <button className="icon-button" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" title="Close sidebar">
            <Icon name="panel" />
          </button>
        </div>

        <nav className="side-nav">
          <button onClick={() => void startNewChat().catch((error) => setSettingsError(error.message))}><Icon name="edit" size={18} /><span>New chat</span></button>
          <button aria-expanded={searchOpen} onClick={() => {
            if (searchOpen && searchQuery) { setSearchQuery(""); void loadChats(); }
            setSearchOpen(!searchOpen);
          }}><Icon name="search" size={18} /><span>Search chats</span></button>
          <button aria-haspopup="dialog" onClick={() => {
            if (window.matchMedia("(max-width: 900px)").matches) setSidebarOpen(false);
            setLiveOpen("connect");
          }}><ScreenIcon /><span>Connect another device</span></button>
          <button onClick={() => void discardDraft().then((ok) => { if (ok) { setShowArchived((value) => !value); setSearchQuery(""); } })}><Icon name="folder" size={18} /><span>{showArchived ? "All chats" : "Archived chats"}</span></button>
          <button onClick={() => void startNewChat(true).catch((error) => setSettingsError(error.message))}><Icon name="temporary" size={18} /><span>Temporary chat</span></button>
        </nav>

        {searchOpen && (
          <div className="search-box">
            <input autoFocus value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search conversations" />
          </div>
        )}
        {conversations.filter((item) => item.temporary ? !showArchived : true).length > 0 && (
          <div className="history">
            <p>{showArchived ? "Archived" : "Recent chats"}</p>
            {conversations.filter((item) => item.temporary ? !showArchived : true).map((item) => (
              <div className={`history-row ${item.id === activeId ? "active" : ""}`} key={item.id}>
                <button onClick={() => void switchChat(item.id).catch(() => setSettingsError("Could not open the conversation."))}>
                  {item.temporary && <Icon name="temporary" size={16} />}
                  <span>{item.title}</span>
                </button>
                <div className="chat-row-actions">
                  <button className="history-more" onClick={() => setChatMenuId(chatMenuId === item.id ? null : item.id)} aria-label="Conversation options"><Icon name="more" size={16} /></button>
                  {chatMenuId === item.id && (
                    <div className="chat-menu">
                      {!item.temporary && <button onClick={() => { setChatMenuId(null); void renameConversation(item); }}>Rename</button>}
                      {!item.temporary && <button onClick={() => { setChatMenuId(null); void toggleArchive(item); }}>{item.archived ? "Unarchive" : "Archive"}</button>}
                      <button onClick={() => { setChatMenuId(null); void deleteConversation(item.id); }}>Delete</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="sidebar-foot">
          <Credit />
          <button onClick={openSettings}>
            <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
            <span>{user.name}</span>
            <Icon name="more" size={18} />
          </button>
        </div>
      </aside>

      <section className={`main-panel${messages.length ? "" : " fresh-chat"}`}>
        <header className="topbar">
          {!sidebarOpen && (
            <button className="icon-button" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
              <Icon name="menu" />
            </button>
          )}
          <button className="model-picker" onClick={openSettings} title={model + " · Settings"}>
            {active?.temporary ? "Temporary chat" : appName}
            {!active?.temporary && <span>{model === GROQ_MODEL ? "GPT-OSS 120B" : model}</span>}
            <Icon name="chevron" size={14} />
          </button>
          <div className="top-actions">
          {messages.length > 0 && <button className="icon-button" aria-label="Copy chat" title="Copy chat" onClick={async () => {
            const text = messages.map((message) => `${message.role === "user" ? "You" : appName}: ${message.content}`).join("\n\n");
            try { await navigator.clipboard.writeText(text); setCopyNotice("Copied"); }
            catch { setCopyNotice("Copy failed"); }
          }}><Icon name="copy" size={18} /></button>}
          <button className="icon-button" onClick={() => setDark(!dark)} aria-label={dark ? "Light mode" : "Dark mode"} title={dark ? "Light mode" : "Dark mode"}>
            <Icon name={dark ? "sun" : "moon"} size={19} />
          </button>
          <button className="icon-button" title="New chat" aria-label="New chat" onClick={() => void startNewChat()}><Icon name="edit" size={19} /></button>
          </div>
        </header>

        {copyNotice && <div className="copy-notice" role="status">{copyNotice}</div>}
        {settingsError && <div className="app-error" role="alert"><span>{settingsError}</span><button onClick={() => setSettingsError("")}>×</button></div>}
        <div className="chat-body">
        {messages.length === 0 ? (
          <div className="welcome">
            <div className="app-mark welcome-logo" aria-hidden="true">
              <span className="orb-orbit" /><span className="orb-orbit" />
            </div>
            <h1>{active?.temporary ? "Temporary chat" : "What can I help with?"}</h1>
          </div>
        ) : (
          <div className="messages" onScroll={(event) => {
            const el = event.currentTarget;
            followReply.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}>
            {messages.map((message) => (
              <div className={`message ${message.role}${message.id === "streaming" ? " responding" : ""}`} key={message.id}>
                {message.role === "assistant" && <div className="app-mark reply-logo" role="img" aria-label={appName} />}
                <div className="message-content">
                  {message.attachments?.length ? (
                    <div className="message-attachments">
                      {message.attachments.map((file) => <span className="file-chip" key={file.path}><Icon name={file.type.startsWith("image/") ? "image" : "attach"} size={15} />{file.name}</span>)}
                    </div>
                  ) : null}
                  {message.id === "streaming" && !message.content && (
                    <span className="thinking-label" role="status">
                      {searchingWeb ? "Searching the web" : "Thinking"}<span aria-hidden="true">…</span>
                    </span>
                  )}
                  {message.role === "assistant" ? (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeHighlight]}
                      components={{
                        a({ children, href }) {
                          return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
                        },
                        pre({ children }) {
                          const plainText = (node: React.ReactNode): string => {
                          if (typeof node === "string" || typeof node === "number") return String(node);
                          if (Array.isArray(node)) return node.map(plainText).join("");
                          if (node && typeof node === "object" && "props" in node) return plainText((node.props as { children?: React.ReactNode }).children);
                          return "";
                        };
                        const code = plainText(children).replace(/\n$/, "");
                          return (
                            <div className="code-block">
                              <pre>{children}</pre>
                              <button onClick={() => void navigator.clipboard.writeText(code)} aria-label="Copy code"><Icon name="copy" size={15} /> Copy</button>
                            </div>
                          );
                        },
                      }}
                    >
                      {message.content || (message.id === "streaming" ? " " : "")}
                    </ReactMarkdown>
                  ) : <p>{message.content}</p>}
                  {message.role === "assistant" && message.id !== "streaming" && (
                    <div className="message-actions">
                      <button onClick={() => navigator.clipboard.writeText(message.content).then(() => setCopyNotice("Copied"), () => setCopyNotice("Copy failed"))} aria-label="Copy"><Icon name="copy" size={16} /></button>
                      <button onClick={() => speakMessage(message.content)} aria-label="Read response aloud"><Icon name="sound" size={17} /></button>
                      {messages.at(-1)?.id === message.id && !loading && (
                        <button onClick={() => void sendMessage("", true)} aria-label="Regenerate response" title="Regenerate with your chat model"><Icon name="refresh" size={16} /></button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}

        <div className="composer-wrap">
          <div className={`composer${webSearch ? " search-active" : ""}`}>
            {attachments.length > 0 && (
              <div className="attachment-list">
                {attachments.map((file) => (
                  <div className="attachment-card" key={file.path}>
                    <Icon name={file.type.startsWith("image/") ? "image" : "attach"} size={17} />
                    <span>{file.name}</span>
                    <button onClick={() => {
                      if (!file.path.startsWith("temporary/")) {
                        void fetch("/api/upload", {
                          method: "DELETE",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ path: file.path }),
                        });
                      }
                      setAttachments((items) => items.filter((item) => item.path !== file.path));
                    }} aria-label={`Remove ${file.name}`}>×</button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={inputRef}
              aria-label={`Message ${appName}`}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia("(pointer: coarse)").matches) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={webSearch ? "Search the web for…" : active?.temporary ? "Message temporary chat" : "Ask anything"}
              rows={1}
            />
            <div className="composer-tools">
              <div>
                <input ref={fileInputRef} type="file" multiple accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,.gif" hidden onChange={(event) => void uploadFiles(event.target.files)} />
                <button aria-label="Attach file" title={webSearch ? "Turn off Web search to attach files" : "Attach file"} onClick={() => fileInputRef.current?.click()} disabled={uploading || webSearch}><Icon name="plus" size={22} /></button>
                {canSearchWeb && <button className="web-search" aria-pressed={webSearch}
                  title={attachments.length ? "Remove files before searching" : "Search the web with shared Groq"}
                  disabled={uploading || attachments.length > 0}
                  onClick={() => { setWebSearch(!webSearch); inputRef.current?.focus(); }}>
                  <Icon name="globe" size={17} />Web search
                </button>}
                {hostedProvider === "groq" && <button className="live-launch" title={`Share screen with ${screenName}`}
                  aria-label={`Live — Share screen with ${screenName}`} aria-haspopup="dialog" disabled={uploading || loading || voiceActive}
                  onClick={() => {
                    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); }
                    setLiveOpen("guide");
                  }}>
                  <ScreenIcon /><span>Live</span>
                </button>}
                {uploading && <span className="uploading-label">Uploading…</span>}
              </div>
              <div>
              <button aria-label={voiceActive ? "Stop voice input" : "Voice input"} title="Voice input" className={voiceActive ? "voice-active" : ""} onClick={toggleVoiceInput}><Icon name="mic" size={20} /></button>
              {loading
                ? <button className="stop-button" onClick={() => abortControllerRef.current?.abort()} aria-label="Stop generating">■</button>
                : <button className="mic-button" aria-label="Send message" onClick={() => void sendMessage()} disabled={uploading || (!input.trim() && !attachments.length)}><Icon name="send" size={21} /></button>}
              </div>
            </div>
          </div>
          {webSearch && <p className="web-hint" role="status">Only this question goes to shared Groq for web search.</p>}
        </div>
        {!messages.length && <div className="prompt-grid">
          {suggestedPrompts.map((prompt) => (
            <button key={prompt.title} onClick={() => {
              setInput((draft) => {
                const prefix = suggestedPrompts.find((item) => draft.startsWith(item.text));
                return prompt.text + draft.slice(prefix?.text.length ?? 0);
              });
              inputRef.current?.focus();
            }}><Icon name={prompt.icon} size={17} />{prompt.title}</button>
          ))}
        </div>}
        </div>
        <p className="disclaimer">{active?.temporary ? "Temporary chats aren’t saved. Usage may still be recorded." : `${appName} can make mistakes. Check important info.`}</p>
      </section>
      {liveOpen && <LiveGuide key={viewerLink?.pin || deviceLink?.pin || voiceLink || liveOpen} connectOnly={liveOpen === "connect"} deviceLink={deviceLink} viewerLink={viewerLink} voiceLink={voiceLink}
        onDismiss={() => { pendingScreenLink.current = ""; setViewerLink(null); setDeviceLink(null); setVoiceLink(""); setLiveOpen(false); void loadUsage(); }} />}
      {settingsOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSettingsOpen(false)}>
          <section className="settings-modal" role="dialog" aria-modal="true" aria-label={`${appName} settings`}>
            <div className="settings-head">
              <div>
                <h2>Settings</h2>
                <p>Configure your account and AI provider</p>
              </div>
              <button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Close settings">×</button>
            </div>
            <div className="settings-section">
              <h3>Account</h3>
              <div className="account-row">
                <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <div><strong>{user.name}</strong><small>{user.email}</small></div>
              </div>
              <label className="settings-field">
                Display name
                <input value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={80} />
              </label>
              <button className="profile-save" onClick={() => void saveProfile()}>Update profile</button>
              <div className="setting-toggle">
                <span><strong>Dark mode</strong><small>Use a darker interface</small></span>
                <button className={`toggle ${dark ? "on" : ""}`} onClick={() => setDark((value) => !value)} aria-label="Toggle dark mode"><span /></button>
              </div>
            </div>
            <div className="settings-section">
              <h3>AI provider</h3>
              <div className="provider-grid">
                {([
                  ["openai", "OpenAI"],
                  ["anthropic", "Anthropic"],
                  ["google", "Google"],
                  ["groq", "Groq"],
                  ["custom", "Custom API"],
                ] as [Provider, string][]).map(([value, label]) => (
                  <button key={value} className={provider === value ? "selected" : ""} onClick={() => changeProvider(value)}>{label}</button>
                ))}
              </div>
              {provider === "custom" && (
                <label className="settings-field">
                  OpenAI-compatible API endpoint
                  <input value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://api.example.com/v1/chat/completions" />
                </label>
              )}
              <label className="settings-field">
                Model
                <input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Model ID" />
              </label>
              <label className="settings-field">
                {hasApiKey ? "Replace API key" : includedModel ? "Personal API key (optional)" : "API key"}
                <input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={hasApiKey ? "Saved securely; leave blank to keep current key" : "Enter provider API key"} autoComplete="new-password" />
              </label>
              {!hasApiKey && !apiKey.trim() && includedModel && (
                <p className="key-status">AI is included for this model. Leave the key blank to use the site’s shared allowance.</p>
              )}
              {hasApiKey && <p className="key-status">API key is encrypted and stored on the server. It is never returned to your browser.</p>}
              {canChooseSharedGroq && !apiKey.trim() && (
                <label className="shared-key-choice">
                  <input type="checkbox" checked={preferSharedGroq} onChange={event => setPreferSharedGroq(event.target.checked)} />
                  Use shared Groq on this device
                </label>
              )}
              <label className="settings-field">
                Temperature: {temperature.toFixed(1)}
                <input type="range" min="0" max="2" step="0.1" value={temperature} onChange={(event) => setTemperature(Number(event.target.value))} />
              </label>
              <label className="settings-field">
                Max output tokens
                <input type="number" min="1" max="32768" value={maxTokens} onChange={(event) => setMaxTokens(Number(event.target.value))} />
              </label>
              {settingsError && <div className="auth-error">{settingsError}</div>}
              {hasApiKey && <button className="remove-key" onClick={async () => {
                const response = await fetch("/api/settings", { method: "DELETE" });
                if (response.ok) setHasApiKey(false);
                else setSettingsError("Could not remove the saved API key.");
              }}>Remove saved API key</button>}
            </div>
            <div className="settings-section usage-section">
              <h3>Usage this month</h3>
              <p>{usage.requests} requests · {(usage.promptTokens + usage.completionTokens).toLocaleString()} tokens</p>
            </div>
            <div className="settings-section about-app">
              <h3>About {appName}</h3>
              <Credit />
              <AppLinks fromChat />
            </div>
            <div className="settings-actions">
              <button className="logout-button" onClick={logout}>Log out</button>
              <button className="save-button" onClick={() => void saveSettings()} disabled={settingsLoading}>{settingsLoading ? "Saving…" : "Save settings"}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
