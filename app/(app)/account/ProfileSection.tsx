"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import type { User } from "@/lib/db";
import { UserAvatar } from "@/components/UserAvatar";
import { SignOutButton } from "@/components/SignOutButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { IconCheck, IconEye, IconEyeOff } from "@/components/icons";
import { SUPPORTED_CURRENCIES } from "@/lib/format";

export interface ProfilePayload {
  name: string;
  email: string;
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
  onToggleReminders: (emailReminders: boolean) => Promise<ProfileResult>;
  autoPhotosAvailable: boolean;
  onToggleAutoPhotos: (autoPhotos: boolean) => Promise<ProfileResult>;
  onUploadAvatar: (file: File) => Promise<ProfileResult>;
  onRemoveAvatar: () => Promise<ProfileResult>;
  /** Shown below the form, inside the same card. */
  children?: ReactNode;
}

type Message = { type: "success" | "error"; text: string };

export default function ProfileSection({
  user,
  hasPassword,
  profileBusy,
  avatarBusy,
  onSave,
  onToggleReminders,
  autoPhotosAvailable,
  onToggleAutoPhotos,
  onUploadAvatar,
  onRemoveAvatar,
  children,
}: ProfileSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user.name || "");
  const [email, setEmail] = useState(user.email || "");
  const [currency, setCurrency] = useState(user.currency || "USD");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [profileMsg, setProfileMsg] = useState<Message | null>(null);
  const [avatarMsg, setAvatarMsg] = useState<Message | null>(null);
  const [reminders, setReminders] = useState(user.emailReminders);
  const [reminderBusy, setReminderBusy] = useState(false);

  useEffect(() => {
    setReminders(user.emailReminders);
  }, [user.emailReminders]);

  const handleToggleReminders = async (next: boolean) => {
    setReminders(next);
    setReminderBusy(true);
    setProfileMsg(null);
    const result = await onToggleReminders(next);
    setReminderBusy(false);
    if (result.ok) {
      setProfileMsg({
        type: "success",
        text: next
          ? "We'll email you when a cooldown ends."
          : "Cooldown emails are off.",
      });
    } else {
      setReminders(!next);
      setProfileMsg({ type: "error", text: result.error });
    }
  };

  const [autoPhotos, setAutoPhotos] = useState(user.autoPhotos);
  const [autoPhotosBusy, setAutoPhotosBusy] = useState(false);

  useEffect(() => {
    setAutoPhotos(user.autoPhotos);
  }, [user.autoPhotos]);

  const handleToggleAutoPhotos = async (next: boolean) => {
    setAutoPhotos(next);
    setAutoPhotosBusy(true);
    setProfileMsg(null);
    const result = await onToggleAutoPhotos(next);
    setAutoPhotosBusy(false);
    if (result.ok) {
      setProfileMsg({ type: "success", text: next ? "Automatic photos are on." : "Automatic photos are off." });
    } else {
      setAutoPhotos(!next);
      setProfileMsg({ type: "error", text: result.error });
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);

    const payload: ProfilePayload = {
      name,
      email,
      currency,
    };

    // A password account must confirm its current password before a new one
    // can be set. OAuth-only accounts may set their first password without
    // it (spec 3.8).
    if (newPassword || currentPassword) {
      if (hasPassword && !currentPassword) {
        setProfileMsg({ type: "error", text: "Current password is required to set a new password." });
        return;
      }
      if (newPassword.length < 8) {
        setProfileMsg({ type: "error", text: "New password must be at least 8 characters." });
        return;
      }
      if (hasPassword) payload.currentPassword = currentPassword;
      payload.newPassword = newPassword;
    }

    const result = await onSave(payload);
    if (result.ok) {
      setCurrentPassword("");
      setNewPassword("");
      setProfileMsg({ type: "success", text: "Account updated successfully." });
    } else {
      setProfileMsg({ type: "error", text: result.error });
    }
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
      <section className="card p-4 sm:p-5">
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

            {/* Inputs: Display Name, Email, and Currency on top line, Current Password and New Password on bottom line */}
            <div className="flex-1 space-y-2.5">
              {/* Top line: Display Name, Email Address & Currency */}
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

              {/* Bottom line: Current Password & New Password */}
              <div className="grid gap-3 sm:grid-cols-2">
                {hasPassword && (
                  <div>
                    <label className="label text-xs mb-1" htmlFor="current-password">
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        id="current-password"
                        type={showOldPassword ? "text" : "password"}
                        className="input pr-8 text-xs sm:text-sm py-1.5 h-9"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Required only to change password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOldPassword(!showOldPassword)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                        tabIndex={-1}
                        title={showOldPassword ? "Hide password" : "Show password"}
                      >
                        {showOldPassword ? <IconEyeOff width={14} height={14} /> : <IconEye width={14} height={14} />}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="label text-xs mb-1" htmlFor="new-password">
                    {hasPassword ? "New Password" : "Set a password (optional)"}
                  </label>
                  <div className="relative">
                    <input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      className="input pr-8 text-xs sm:text-sm py-1.5 h-9"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={8}
                      placeholder="Min 8 characters"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                      tabIndex={-1}
                      title={showNewPassword ? "Hide password" : "Show password"}
                    >
                      {showNewPassword ? <IconEyeOff width={14} height={14} /> : <IconEye width={14} height={14} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {avatarMsg && (
            <div
              className={`rounded-lg px-3 py-1.5 text-xs ${
                avatarMsg.type === "success"
                  ? "border border-accent/30 bg-accent-soft text-accent"
                  : "border border-danger-line bg-danger-soft text-danger"
              }`}
            >
              {avatarMsg.text}
            </div>
          )}

          {profileMsg && (
            <div
              className={`rounded-lg px-3 py-1.5 text-xs ${
                profileMsg.type === "success"
                  ? "border border-accent/30 bg-accent-soft text-accent"
                  : "border border-danger-line bg-danger-soft text-danger"
              }`}
            >
              {profileMsg.text}
            </div>
          )}

          <label className="flex items-start gap-2.5 pt-1 text-xs text-ink">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={reminders}
              disabled={reminderBusy}
              onChange={(e) => void handleToggleReminders(e.target.checked)}
            />
            <span>
              <span className="font-medium">Email me when a cooldown ends</span>
              <span className="mt-0.5 block text-muted">
                One email per wishlist item, after its wait is over. On by default.
              </span>
            </span>
          </label>

          {autoPhotosAvailable && (
            <label className="flex items-start gap-2.5 text-xs text-ink">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={autoPhotos}
                disabled={autoPhotosBusy}
                onChange={(e) => void handleToggleAutoPhotos(e.target.checked)}
              />
              <span>
                <span className="font-medium">Find photos for items automatically</span>
                <span className="mt-0.5 block text-muted">
                  Sends the item&apos;s name and brand to Openverse, a library of openly licensed images. Your own
                  photos are never replaced. smpl. uses Openverse but is not endorsed or certified by it.
                </span>
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <SignOutButton className="btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 text-danger hover:bg-danger-soft hover:border-danger-line transition-colors" />
              <button
                type="submit"
                className="btn-primary px-4 py-1.5 text-xs"
                disabled={profileBusy}
              >
                <IconCheck width={14} height={14} />
                {profileBusy ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </form>
        {children}
      </section>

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
