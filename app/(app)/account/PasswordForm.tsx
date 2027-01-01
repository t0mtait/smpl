"use client";

import { useState, type FormEvent } from "react";
import Notice, { type Message } from "./Notice";
import PasswordField from "./PasswordField";
import type { ProfilePayload, ProfileResult } from "./ProfileSection";

/** Changes the password, or sets the first one on an account that signs in with Google or Apple. */
export default function PasswordForm({
  hasPassword,
  busy,
  onSave,
}: {
  hasPassword: boolean;
  busy: boolean;
  onSave: (payload: ProfilePayload) => Promise<ProfileResult>;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [message, setMessage] = useState<Message | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const result = await onSave({ newPassword: next, ...(hasPassword ? { currentPassword: current } : {}) });
    if (!result.ok) return setMessage({ type: "error", text: result.error });
    setCurrent("");
    setNext("");
    setMessage({ type: "success", text: "Password updated. Other devices were signed out." });
  };

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {hasPassword && (
          <PasswordField
            id="current-password"
            label="Current password"
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
          />
        )}
        <PasswordField
          id="new-password"
          label={hasPassword ? "New password" : "Set a password (optional)"}
          value={next}
          onChange={setNext}
          autoComplete="new-password"
          placeholder="Min 8 characters"
          minLength={8}
        />
      </div>
      <Notice message={message} />
      <div className="flex justify-end">
        <button type="submit" disabled={busy} className="btn-primary px-4 py-1.5 text-xs max-sm:w-full">
          {busy ? "Saving…" : hasPassword ? "Change password" : "Set password"}
        </button>
      </div>
    </form>
  );
}
