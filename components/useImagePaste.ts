"use client";

import { useEffect, useRef } from "react";
import { imageFromClipboard } from "@/lib/clipboard-image";

/** While enabled, hand any pasted image to `onImage`. Other pastes are left alone. */
export function useImagePaste(enabled: boolean, onImage: (file: File) => void): void {
  const handler = useRef(onImage);
  useEffect(() => {
    handler.current = onImage;
  });

  useEffect(() => {
    if (!enabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target;
      const inTextField =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      const file = imageFromClipboard(e.clipboardData, inTextField);
      if (!file) return;
      e.preventDefault();
      handler.current(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [enabled]);
}
