"use client";

import { useRef } from "react";
import { ItemPhoto } from "@/components/ui";
import { PasteImageButton } from "@/components/PasteImageButton";

/** The photo block of the editors: preview, add or replace, paste, remove. */
export function PhotoField({
  src,
  alt,
  busy,
  onFile,
  onRemove,
  onError,
}: {
  src: string | null;
  alt: string;
  busy: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
  onError: (message: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-line bg-wash">
        <ItemPhoto src={src} alt={alt} size={80} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
        <button
          type="button"
          className="btn-secondary text-xs py-1.5 px-3"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
        >
          {busy ? "Working…" : src ? "Replace photo" : "Add photo"}
        </button>
        <PasteImageButton onImage={onFile} onError={onError} disabled={busy} />
        {src ? (
          <button
            type="button"
            className="text-xs text-muted underline hover:text-danger"
            onClick={onRemove}
            disabled={busy}
          >
            Remove
          </button>
        ) : null}
        <span className="text-[11px] text-muted">or paste an image</span>
      </div>
    </div>
  );
}
