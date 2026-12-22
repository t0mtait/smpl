"use client";

import { useEffect, useState } from "react";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/** For phones, and for people who do not guess the paste shortcut. */
export function PasteImageButton({
  onImage,
  onError,
  disabled = false,
}: {
  onImage: (file: File) => void;
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  // Decided after mount: the server has no clipboard to ask about.
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    setSupported(typeof navigator.clipboard?.read === "function");
  }, []);

  if (!supported) return null;

  const paste = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        onImage(new File([blob], `pasted-image.${EXTENSIONS[blob.type] ?? "png"}`, { type: blob.type }));
        return;
      }
      onError("There is no image on the clipboard.");
    } catch {
      onError("Your browser blocked clipboard access. Press Ctrl+V or ⌘V instead.");
    }
  };

  return (
    <button type="button" className="btn-secondary text-xs py-1.5 px-3" onClick={paste} disabled={disabled}>
      Paste image
    </button>
  );
}
