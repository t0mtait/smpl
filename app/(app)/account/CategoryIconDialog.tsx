"use client";

import { useEffect, useRef, useState } from "react";
import { CategoryIconImage, PresetIcon, useCategoryIcons } from "@/components/CategoryIcons";
import { IconTag } from "@/components/icons";
import { PasteImageButton } from "@/components/PasteImageButton";
import { useImagePaste } from "@/components/useImagePaste";
import { ICON_PRESETS, type CategoryIcon, type IconPreset } from "@/lib/category-icons";
import { formatCategory } from "@/lib/format";
import { sendJson, uploadPhoto } from "@/lib/save-client";

/** What the dialog is open for. The subcategory is "" for a category. */
export interface IconTarget {
  category: string;
  subcategory: string;
}

const labelOf = ({ category, subcategory }: IconTarget) => subcategory || formatCategory(category);

/** The icon a category or subcategory has of its own, as the button that changes it. */
export function CategoryIconButton({ target, onOpen }: { target: IconTarget; onOpen: (target: IconTarget) => void }) {
  const { icons } = useCategoryIcons();
  const own = icons.find((i) => i.category === target.category && i.subcategory === target.subcategory);
  const small = target.subcategory !== "";
  return (
    <button
      type="button"
      onClick={() => onOpen(target)}
      aria-label={`Icon for ${labelOf(target)}`}
      title="Change icon"
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-md border text-muted transition-colors hover:border-accent hover:text-accent [&_.photo-empty]:bg-none [&_.photo-empty]:text-inherit ${
        own ? "border-line bg-card" : "border-dashed border-line-strong"
      } ${small ? "mr-1.5 h-7 w-7 sm:h-6 sm:w-6 [&_svg]:h-4 [&_svg]:w-4" : "h-9 w-9 sm:h-8 sm:w-8 [&_svg]:h-5 [&_svg]:w-5"}`}
    >
      {own ? <CategoryIconImage icon={own} size={small ? 24 : 32} /> : <IconTag className="opacity-60" />}
    </button>
  );
}

/** Choose a ready-made icon, or upload or paste one. Saved at once. */
export function CategoryIconDialog({ target, onClose }: { target: IconTarget; onClose: () => void }) {
  const { icons, setIcons } = useCategoryIcons();
  const own = icons.find((i) => i.category === target.category && i.subcategory === target.subcategory);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => closeRef.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async (send: () => Promise<{ icons: CategoryIcon[] } | { error: string }>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await send();
    setBusy(false);
    if ("error" in result) return setError(result.error);
    setIcons(result.icons);
    onClose();
  };

  const choose = (preset: IconPreset | null) =>
    save(async () => {
      const result = await sendJson(
        "POST",
        "/api/user/categories",
        { action: "set_icon", ...target, preset },
        "Could not save the icon."
      );
      return result.ok ? { icons: result.data.icons as CategoryIcon[] } : { error: result.error };
    });

  const upload = (file: File) =>
    save(async () => {
      const result = await uploadPhoto<CategoryIcon[]>(`/api/user/categories/icon?${new URLSearchParams({ ...target })}`, file);
      return "error" in result ? result : { icons: result.item };
    });

  useImagePaste(!busy, upload);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-icon-title"
      className="dialog fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="card dialog-card max-h-full w-full max-w-md overflow-y-auto border border-line bg-card p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="category-icon-title" className="display text-lg">
          Icon for {labelOf(target)}
        </h3>
        <p className="mt-1 text-xs text-muted">Shown for items without a photo.</p>

        <div className="mt-4 grid grid-cols-6 gap-1.5 sm:grid-cols-8">
          {ICON_PRESETS.map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={own?.preset === preset}
              disabled={busy}
              onClick={() => choose(preset)}
              className={`flex aspect-square items-center justify-center rounded-lg border transition-colors ${
                own?.preset === preset
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-line text-ink-soft hover:border-accent hover:text-accent"
              }`}
            >
              <PresetIcon preset={preset} />
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Icon image"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <button
            type="button"
            className="btn-secondary px-3 py-1.5 text-xs"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
          >
            {busy ? "Saving…" : "Upload image"}
          </button>
          <PasteImageButton onImage={upload} onError={setError} disabled={busy} />
          <span className="text-[11px] text-muted">or paste an image</span>
        </div>
        {error ? <p role="alert" className="mt-3 text-xs text-danger">{error}</p> : null}

        <div className="dialog-actions mt-5 flex items-center justify-end gap-2">
          {own ? (
            <button type="button" onClick={() => choose(null)} disabled={busy} className="btn border border-line text-xs text-danger">
              Remove icon
            </button>
          ) : null}
          <button ref={closeRef} type="button" onClick={onClose} className="btn border border-line text-xs">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
