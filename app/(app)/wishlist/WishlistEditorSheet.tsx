"use client";

import { useEffect, useRef, useState } from "react";
import type { WishlistItem } from "@/lib/db";
import { shouldAutoSelectInput } from "@/lib/device";
import { EditorSheet } from "@/components/EditorSheet";
import { PriorityRing } from "@/components/ui";
import { PhotoField } from "@/components/PhotoField";
import { useImagePaste } from "@/components/useImagePaste";
import { sendJson } from "@/lib/save-client";
import { IconCheck, IconTrash } from "@/components/icons";
import type { WishlistActions } from "./useWishlistActions";
import { uploadWishPhoto } from "./wish-photo";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";

interface WishlistEditorSheetProps {
  item: WishlistItem | null; // open while non-null
  currencySymbol: string;
  categoryNames: string[];
  subOptions: (category: string, current?: string) => string[];
  onClose: () => void;
  onReopen: (item: WishlistItem) => void; // after a failed save, with what was typed
  actions: WishlistActions;
  onConvert: (item: WishlistItem) => void; // opens the existing convert modal
}

export function WishlistEditorSheet({
  item,
  currencySymbol,
  categoryNames,
  subOptions,
  onClose,
  onReopen,
  actions,
  onConvert,
}: WishlistEditorSheetProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editSubcategory, setEditSubcategory] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editPriority, setEditPriority] = useState<number>(50);
  const [editCooldown, setEditCooldown] = useState("30");
  const [editError, setEditError] = useState<string | null>(null);
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  /** The wish whose photo is being saved. */
  const [busyId, setBusyId] = useState<number | null>(null);
  const itemId = item?.id ?? null;
  const photoBusy = itemId !== null && busyId === itemId;
  // Same approach as ItemEditorDrawer: the fields survive closing.
  const fieldsFor = useRef<number | null>(null);
  const openId = useRef<number | null>(null);
  const failedSave = useRef<string | null>(null);

  // Load the item's fields whenever a different item is opened.
  useEffect(() => {
    openId.current = itemId;
    if (!item) return;
    const failure = failedSave.current;
    failedSave.current = null;
    if (failure) return setEditError(failure);
    fieldsFor.current = item.id;
    setEditName(item.name);
    setEditCategory(item.category);
    setEditSubcategory(item.subcategory || "");
    setEditPrice(item.price === null ? "" : String(item.price));
    setEditUrl(item.url);
    setEditNotes(item.notes);
    setEditPriority(item.priority);
    setEditCooldown(String(item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS));
    setPhotoPath(item.photoPath);
    setEditError(null);
    // Only re-seed when the opened item changes, not on every parent re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  // Focus the name on desktop only (avoids phone keyboard clutter).
  useEffect(() => {
    if (!itemId) return;
    const timer = setTimeout(() => {
      if (nameRef.current && shouldAutoSelectInput()) {
        nameRef.current.focus();
        nameRef.current.select();
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [itemId]);

  // uploadPhoto needs a loaded item, so the paste hook reaches it through a ref.
  const uploadRef = useRef<(file: File) => void>(() => {});
  useImagePaste(Boolean(item) && !photoBusy, (file) => uploadRef.current(file));

  if (!item) return null;

  /** Saves a photo change at once. The sheet may show another wish, or none, by the time it is done. */
  const changePhoto = async (send: () => Promise<{ item: WishlistItem } | { error: string }>) => {
    const { id, name } = item;
    setBusyId(id);
    setEditError(null);
    const result = await send();
    setBusyId((current) => (current === id ? null : current));
    const stillOpen = openId.current === id;
    if ("error" in result) {
      if (stillOpen) setEditError(result.error);
      else actions.report(`“${name}”: ${result.error}`);
      return;
    }
    actions.merge(result.item);
    if (stillOpen) setPhotoPath(result.item.photoPath);
  };

  const uploadPhoto = (file: File) => void changePhoto(() => uploadWishPhoto(item.id, file));
  uploadRef.current = uploadPhoto;

  const removePhoto = () =>
    void changePhoto(async () => {
      const result = await sendJson("PATCH", `/api/wishlist/${item.id}`, { photoPath: null }, "Could not remove the photo.");
      return result.ok ? { item: result.data.item as WishlistItem } : { error: result.error };
    });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    const saving = item;
    actions.save(
      saving.id,
      {
        name: editName.trim(),
        category: editCategory.trim() || "misc",
        subcategory: editSubcategory.trim(),
        price: editPrice.trim() === "" ? null : Number(editPrice),
        url: editUrl.trim(),
        notes: editNotes.trim(),
        priority: editPriority,
        cooldownDays: Number(editCooldown) || DEFAULT_COOLDOWN_DAYS,
      },
      (message) => {
        if (openId.current !== null || fieldsFor.current !== saving.id) {
          return actions.report(`“${saving.name}”: ${message}`);
        }
        failedSave.current = message;
        onReopen(saving);
      }
    );
    onClose();
  };

  // Close first, so the undo toast is not hidden behind the sheet.
  const closeThen = (action: (item: WishlistItem) => void) => () => {
    onClose();
    action(item);
  };

  return (
    <EditorSheet
      title="Edit wishlist item"
      error={editError}
      onClose={onClose}
      onSubmit={save}
      actions={
        <>
          <button type="button" onClick={closeThen((wish) => actions.skip(wish))} className="btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" title="Skip (counts as money not spent)">
            <IconTrash width={14} height={14} />
            Skip (count as saved)
          </button>
          <button type="button" onClick={closeThen((wish) => actions.skip(wish, false))} className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" title="Remove without counting it as money not spent">
            Remove without counting
          </button>
          <button type="button" onClick={closeThen(onConvert)} className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-accent hover:bg-accent-soft" title="Mark as bought and move to inventory">
            <IconCheck width={14} height={14} />
            Bought
          </button>
        </>
      }
    >
      <PhotoField
        src={photoPath ? `/api/photos/${photoPath}` : null}
        alt={item.name}
        busy={photoBusy}
        onFile={uploadPhoto}
        onRemove={removePhoto}
        onError={setEditError}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="edit-name">Item name *</label>
          <input ref={nameRef} id="edit-name" className="input" required value={editName} onChange={(e) => setEditName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="edit-price">Price ({currencySymbol})</label>
          <input id="edit-price" type="number" min="0" step="0.01" className="input" placeholder="e.g. 120" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="edit-cat">Category</label>
          <input id="edit-cat" list="edit-category-suggestions" className="input" value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
          <datalist id="edit-category-suggestions">
            {categoryNames.map((c) => (<option key={c} value={c} />))}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="edit-subcat">Subcategory</label>
          <input id="edit-subcat" list="edit-subcategory-suggestions" className="input" value={editSubcategory} onChange={(e) => setEditSubcategory(e.target.value)} />
          <datalist id="edit-subcategory-suggestions">
            {subOptions(editCategory).map((s) => (<option key={s} value={s} />))}
          </datalist>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="label mb-0" htmlFor="edit-priority">Priority</label>
          <span className="text-xs font-semibold tabular text-muted">{editPriority}</span>
        </div>
        <div className="flex items-center gap-3 min-w-0">
          <PriorityRing priority={editPriority} size={38} stroke={3.5} />
          <input id="edit-priority" type="range" min="0" max="100" value={editPriority} onChange={(e) => setEditPriority(Number(e.target.value))} className="flex-1 min-w-0 accent-brand h-2 bg-wash rounded-lg cursor-pointer" />
          <input type="number" min="0" max="100" value={editPriority} onChange={(e) => { const val = e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value))); setEditPriority(val); }} className="input w-16 shrink-0 py-1 px-2 text-center text-sm font-semibold tabular" />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="edit-cooldown">Cooldown (days)</label>
        <input id="edit-cooldown" type="number" min="1" max="3650" value={editCooldown} onChange={(e) => setEditCooldown(e.target.value)} className="input w-28 tabular" />
        <p className="text-xs text-muted mt-1">Default is 30 days.</p>
      </div>

      <div>
        <label className="label" htmlFor="edit-url">Store / Shopping Link</label>
        <input id="edit-url" type="url" className="input" placeholder="https://..." value={editUrl} onChange={(e) => setEditUrl(e.target.value)} />
      </div>

      <div>
        <label className="label" htmlFor="edit-notes">Notes</label>
        <textarea id="edit-notes" rows={2} className="input" placeholder="Why do you want this?" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
      </div>
    </EditorSheet>
  );
}
