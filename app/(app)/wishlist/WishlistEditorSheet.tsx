"use client";

import { useEffect, useRef, useState } from "react";
import type { WishlistItem } from "@/lib/db";
import { shouldAutoSelectInput } from "@/lib/device";
import { EditorSheet } from "@/components/EditorSheet";
import { PriorityRing } from "@/components/ui";
import { IconCheck, IconTrash } from "@/components/icons";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";

interface WishlistEditorSheetProps {
  item: WishlistItem | null; // open while non-null
  currencySymbol: string;
  categoryNames: string[];
  subOptions: (category: string, current?: string) => string[];
  onClose: () => void;
  onSaved: (item: WishlistItem) => void;
  onSkip: (item: WishlistItem) => void; // counts as money not spent
  onRemove: (item: WishlistItem) => void; // does not count
  onConvert: (item: WishlistItem) => void; // opens the existing convert modal
}

export function WishlistEditorSheet({
  item,
  currencySymbol,
  categoryNames,
  subOptions,
  onClose,
  onSaved,
  onSkip,
  onRemove,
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
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const itemId = item?.id ?? null;

  // Load the item's fields whenever a different item is opened.
  useEffect(() => {
    if (!item) return;
    setEditName(item.name);
    setEditCategory(item.category);
    setEditSubcategory(item.subcategory || "");
    setEditPrice(item.price === null ? "" : String(item.price));
    setEditUrl(item.url);
    setEditNotes(item.notes);
    setEditPriority(item.priority);
    setEditCooldown(String(item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS));
    setEditBusy(false);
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

  if (!item) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setEditBusy(true);
    setEditError(null);

    try {
      const res = await fetch(`/api/wishlist/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          category: editCategory.trim() || "misc",
          subcategory: editSubcategory.trim(),
          price: editPrice.trim() === "" ? null : Number(editPrice),
          url: editUrl.trim(),
          notes: editNotes.trim(),
          priority: editPriority,
          cooldownDays: Number(editCooldown) || DEFAULT_COOLDOWN_DAYS,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setEditError(data.error ?? "Failed to update item.");
        setEditBusy(false);
        return;
      }

      const data = await res.json();
      onSaved(data.item as WishlistItem);
      setEditBusy(false);
      onClose();
    } catch {
      setEditError("Network error. Try again.");
      setEditBusy(false);
    }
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
      busy={editBusy}
      onClose={onClose}
      onSubmit={save}
      actions={
        <>
          <button type="button" onClick={closeThen(onSkip)} className="btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" title="Skip (counts as money not spent)">
            <IconTrash width={14} height={14} />
            Skip (count as saved)
          </button>
          <button type="button" onClick={closeThen(onRemove)} className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" title="Remove without counting it as money not spent">
            Remove without counting
          </button>
          <button type="button" onClick={closeThen(onConvert)} className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-accent hover:bg-accent-soft" title="Mark as bought and move to inventory">
            <IconCheck width={14} height={14} />
            Bought
          </button>
        </>
      }
    >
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
