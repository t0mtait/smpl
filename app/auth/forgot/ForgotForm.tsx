"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { FORGOT_CONFIRMATION } from "@/lib/account-privacy";

export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || "Something went wrong");
        setBusy(false);
        return;
      }
      setMessage(data.message || FORGOT_CONFIRMATION);
      setBusy(false);
    } catch {
      setError("Network error. Try again.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      {error ? (
        <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">{error}</div>
      ) : null}
      {message ? (
        <div className="rounded-lg border border-accent/30 bg-accent-soft p-3 text-sm text-ink">{message}</div>
      ) : null}
      <div>
        <label className="label" htmlFor="forgot-email">
          Email
        </label>
        <input
          id="forgot-email"
          type="email"
          className="input"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          autoFocus
        />
      </div>
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy ? "Just a moment…" : "Send reset email"}
      </button>
    </form>
  );
}
