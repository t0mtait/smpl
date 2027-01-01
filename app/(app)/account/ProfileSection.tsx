"use client";

import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { User } from "@/lib/db";
import { UserAvatar } from "@/components/UserAvatar";
import { SignOutButton } from "@/components/SignOutButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { IconCheck } from "@/components/icons";
import { SUPPORTED_CURRENCIES } from "@/lib/format";
import Notice, { type Message } from "./Notice";
import PasswordField from "./PasswordField";

export interface ProfilePayload {
  name?: string;
  email?: string;
  currency?: string;
  currentPassword?: string;
  newPassword?: string;
}

/** Outcome of a profile mutation, so the section can render the right message. */
export type ProfileResult = { ok: true } | { ok: false; error: string };

interface ProfileSectionProps {
  user: User;
  /** False only for OAuth-only accounts that have never set a password. */
  hasPassword: boolean;
  profileBusy: boolean;
  avatarBusy: boolean;
  onSave: (payload: ProfilePayload) => Promise<ProfileResult>;
  onUploadAvatar: (file: File) => Promise<ProfileResult>;
  onRemoveAvatar: () => Promise<ProfileResult>;
}

export default function ProfileSection({
  user,
  hasPassword,
  profileBusy,
  avatarBusy,
  onSave,
  onUploadAvatar,
  onRemoveAvatar,
}: ProfileSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user.name || "");
  const [email, setEmail] = useState(user.email || "");
  const [currency, setCurrency] = useState(user.currency || "USD");

  const [currentPassword, setCurrentPassword] = useState("");
  // The server asks for the password before it changes the sign-in email.
  const needsPassword = hasPassword && email.trim().toLowerCase() !== user.email.toLowerCase();

  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [profileMsg, setProfileMsg] = useState<Message | null>(null);
  const [avatarMsg, setAvatarMsg] = useState<Message | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);

    const result = await onSave({ name, email, currency, ...(needsPassword ? { currentPassword } : {}) });
    if (result.ok) setCurrentPassword("");
    setProfileMsg(
      result.ok ? { type: "success", text: "Account updated." } : { type: "error", text: result.error }
    );
  };

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarMsg(null);
    const result = await onUploadAvatar(file);
    if (result.ok) {
      setAvatarMsg({ type: "success", text: "Profile photo updated." });
    } else {
      setAvatarMsg({ type: "error", text: result.error });
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const confirmDeleteAvatar = async () => {
    setConfirmRemoveAvatar(false);
    setAvatarMsg(null);

    const result = await onRemoveAvatar();
    if (result.ok) {
      setAvatarMsg({ type: "success", text: "Profile photo removed." });
    } else {
      setAvatarMsg({ type: "error", text: result.error });
    }
  };

  return (
    <>
      <form onSubmit={handleSave} className="space-y-3.5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {/* Clickable Profile Photo */}
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
              id="avatar-upload-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarBusy}
              className="group relative cursor-pointer rounded-full p-0.5 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-accent"
              title="Click to change profile picture"
            >
              <UserAvatar
                name={user.name}
                email={user.email}
                avatarPath={user.avatarPath}
                size={58}
                className="ring-2 ring-line transition-opacity group-hover:opacity-85"
              />
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/40 opacity-0 transition-opacity group-hover:opacity-100 text-paper text-[10px] font-medium">
                Change
              </span>
            </button>

            {user.avatarPath && (
              <button
                type="button"
                onClick={() => setConfirmRemoveAvatar(true)}
                disabled={avatarBusy}
                className="text-[10px] text-danger hover:underline"
              >
                Remove picture
              </button>
            )}
          </div>

          <div className="flex-1 space-y-2.5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label text-xs mb-1" htmlFor="user-name">
                  Display Name
                </label>
                <input
                  id="user-name"
                  type="text"
                  className="input text-xs sm:text-sm py-1.5 h-9"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tom"
                />
              </div>
              <div>
                <label className="label text-xs mb-1" htmlFor="user-email">
                  Email Address
                </label>
                <input
                  id="user-email"
                  type="email"
                  className="input text-xs sm:text-sm py-1.5 h-9"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label text-xs mb-1" htmlFor="user-currency">
                  Currency
                </label>
                <select
                  id="user-currency"
                  className="input text-xs sm:text-sm py-1.5 h-9"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {needsPassword && (
              <PasswordField
                id="email-password"
                label="Current password, to change email"
                value={currentPassword}
                onChange={setCurrentPassword}
                autoComplete="current-password"
              />
            )}
          </div>
        </div>

        <Notice message={avatarMsg} />
        <Notice message={profileMsg} />

        {/* On phones the two share the row, or stack on the narrowest, at one width. */}
        <div className="gap-2 pt-1 max-sm:grid max-sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))] sm:flex sm:justify-end">
          <SignOutButton className="btn-secondary px-3 py-1.5 text-xs text-danger hover:bg-danger-soft hover:border-danger-line" />
          <button type="submit" className="btn-primary px-3 py-1.5 text-xs" disabled={profileBusy}>
            <IconCheck width={14} height={14} />
            {profileBusy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmRemoveAvatar}
        title="Remove profile picture?"
        message="Are you sure you want to remove your profile photo? Your avatar will revert to your initials."
        confirmLabel="Remove photo"
        busy={avatarBusy}
        onConfirm={confirmDeleteAvatar}
        onCancel={() => setConfirmRemoveAvatar(false)}
      />
    </>
  );
}
