// Network only. Never cache private messages, API responses, files or account pages.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
    <html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex"><title>Offline | Muzamil Mir’s AI</title>
    <style>body{margin:0;background:#e0efe8;color:#103d42;display:grid;min-height:100dvh;place-items:center;font:16px/1.6 system-ui}main{max-width:24rem;padding:2rem}h1{font:2.6rem Georgia}a{display:inline-block;color:white;background:#103d42;border-radius:12px;padding:.6rem 1.4rem;text-decoration:none}</style>
    </head><body><main><strong>Muzamil Mir’s AI</strong><h1>You’re offline.</h1>
    <p>Reconnect to the internet to sign in or continue chatting.</p>
    <a href="">Try again</a></main></body></html>`, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
    })));
});
