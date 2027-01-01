"use client";

import { useEffect, useState } from "react";
import Notice, { type Message } from "./Notice";
import type { ProfileResult } from "./ProfileSection";

/** Whether photos are looked up for items that have none. */
export default function AutoPhotosToggle({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: (autoPhotos: boolean) => Promise<ProfileResult>;
}) {
  const [checked, setChecked] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => {
    setChecked(enabled);
  }, [enabled]);

  const toggle = async (next: boolean) => {
    setChecked(next);
    setBusy(true);
    setMessage(null);
    const result = await onToggle(next);
    setBusy(false);
    if (!result.ok) {
      setChecked(!next);
      return setMessage({ type: "error", text: result.error });
    }
    setMessage({ type: "success", text: next ? "Automatic photos are on." : "Automatic photos are off." });
  };

  return (
    <div className="space-y-2">
      <label className="flex items-start gap-2.5 text-xs text-ink">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={checked}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        <span>
          <span className="text-sm font-medium">Find photos for items automatically</span>
          <span className="mt-0.5 block text-muted">
            Sends the item&apos;s name and brand to Openverse, a library of openly licensed images. Your own photos
            are never replaced. smpl. uses Openverse but is not endorsed or certified by it.
          </span>
        </span>
      </label>
      <Notice message={message} />
    </div>
  );
}
