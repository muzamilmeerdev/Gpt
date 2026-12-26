"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { appName } from "@/lib/site";

export default function ResetPasswordPage() {
  const [accessToken, setAccessToken] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("Open your password reset link from your email.");
  const [ready, setReady] = useState(false);
  const [complete, setComplete] = useState(false);

  const reset = async (event: FormEvent) => {
    event.preventDefault();
    let token = accessToken;
    if (!token) {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      token = hash.get("access_token") || "";
      if (!token || hash.get("type") !== "recovery") {
        setMessage("This recovery link is missing or expired. Request a new link and try again.");
        return;
      }
      setAccessToken(token);
      setReady(true);
      setMessage("Choose a new password for your account.");
      return;
    }
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: token, password }),
    });
    const data = await response.json();
    setMessage(response.ok ? "Password updated. You can now log in." : data.error);
    if (response.ok) {
      setReady(false);
      setComplete(true);
      setAccessToken("");
      setPassword("");
    }
  };

  return (
    <main className="auth-page reset-page">
      <section className="auth-card">
        <div className="reset-brand"><span className="app-mark" aria-hidden="true" />{appName}</div>
        <h1>Reset password</h1>
        <p>{message}</p>
        {!ready && !complete && <button className="auth-submit" onClick={() => {
          const hash = new URLSearchParams(window.location.hash.slice(1));
          const token = hash.get("access_token");
          if (!token || hash.get("type") !== "recovery") {
            setMessage("This recovery link is missing or expired. Request a new link and try again.");
            return;
          }
          setAccessToken(token);
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
          setReady(true);
          setMessage("Choose a new password for your account.");
        }}>Verify recovery link</button>}
        {ready && (
          <form onSubmit={reset}>
            <label>
              New password
              <input type="password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
            </label>
            <button className="auth-submit" type="submit">Update password</button>
          </form>
        )}
        <Link className="auth-switch" href="/">Return to {appName}</Link>
      </section>
    </main>
  );
}
