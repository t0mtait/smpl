"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory, getCurrencySymbol } from "@/lib/format";
import { isOffloadedItem } from "@/lib/domain";
import { compressImage } from "@/lib/image-compression";
import { handleFormQuickSave } from "@/lib/keyboard";
import { shouldAutoSelectInput } from "@/lib/device";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ItemPhoto } from "@/components/ui";
import { useUndoToast } from "@/components/UndoToast";
import { IconArrowRight, IconCopy, IconFlame, IconTrash, IconUndo, IconX } from "@/components/icons";

type Usage = "daily" | "monthly" | "rare" | "seasonal";

function normalizeUsage(freq: string | null | undefined): Usage {
  if (freq === "daily" || freq === "weekly") return "daily";
  if (freq === "rare" || freq === "never") return "rare";
  if (freq === "seasonal") return "seasonal";
  return "monthly";
}

/** Value for an <input type="date">: only a full YYYY-MM-DD is valid. */
function dateInputValue(v: string | null | undefined): string {
  return v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "";
}

export interface ItemEditorDrawerProps {
  /** The item being edited. The drawer is open while this is non-null. */
  item: Item | null;
  onClose: () => void;
  /** The server saved a change (fields or photo). */
  onSaved: (item: Item) => void;
  /** The item left this list: deleted, staged in Purgatory, or restored to inventory. */
  onRemoved: (id: number, reason: "deleted" | "purgatory" | "restored") => void;
  /** A duplicate was created. */
  onDuplicated?: (item: Item) => void;
  initialCategories?: UserCategoryGroup[];
}

/**
 * One editor for every item list (Inventory, Purgatory, Offloaded).
 * Slide-over on desktop, full-height sheet on mobile. Edits every field,
 * including the photo and where the item lives.
 */
export function ItemEditorDrawer({
  item,
  onClose,
  onSaved,
  onRemoved,
  onDuplicated,
  initialCategories,
}: ItemEditorDrawerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showUndoToast } = useUndoToast();
  const currencySymbol = getCurrencySymbol();
  const { userCategories, subOptions } = useUserCategories(initialCategories);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("misc");
  const [subcategory, setSubcategory] = useState("");
  const [quality, setQuality] = useState("");
  const [usage, setUsage] = useState<Usage>("monthly");
  const [value, setValue] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [acquired, setAcquired] = useState("");
  const [offloadedDate, setOffloadedDate] = useState("");
  const [purgatoryDate, setPurgatoryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [photoPath, setPhotoPath] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isPurgatory = item?.status === "purgatory";
  const isOffloaded = item ? isOffloadedItem(item) : false;
  const itemId = item?.id ?? null;

  // Load the item's fields whenever a different item is opened.
  useEffect(() => {
    if (!item) return;
    setName(item.name);
    setBrand(item.brand || "");
    setCategory(item.category || "misc");
    setSubcategory(item.subcategory || "");
    setQuality((item.quality || "").toLowerCase());
    setUsage(normalizeUsage(item.useFrequency));
    setValue(item.currentValue === null ? "" : String(item.currentValue));
    setPrice(item.purchasePrice === null ? "" : String(item.purchasePrice));
    setLocation(item.location || "");
    setAcquired(dateInputValue(item.purchaseDate));
    setOffloadedDate(dateInputValue(item.offloadedDate));
    setPurgatoryDate(dateInputValue(item.purgatoryDate));
    setNotes(item.description || "");
    setPhotoPath(item.photoPath);
    setError(null);
    // Only re-seed when the opened item changes, not on every parent re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  // Focus the name on desktop only (avoids phone keyboard clutter).
  useEffect(() => {
    if (!itemId) return;
    const t = setTimeout(() => {
      if (nameRef.current && shouldAutoSelectInput()) {
        nameRef.current.focus();
        nameRef.current.select();
      }
    }, 60);
    return () => clearTimeout(t);
  }, [itemId]);

  useEffect(() => {
    if (!itemId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmDelete) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [itemId, confirmDelete, onClose]);

  if (!item) return null;

  const call = async (url: string, init: RequestInit): Promise<Response | null> => {
    try {
      return await fetch(url, init);
    } catch {
      setError("Network error. Try again.");
      return null;
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const res = await call(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        brand: brand.trim(),
        category: category.trim() || "misc",
        subcategory: subcategory.trim(),
        quality: quality.trim(),
        location: location.trim(),
        useFrequency: usage,
        // Blank money stays "unknown" (null), never $0.
        currentValue: value.trim() === "" ? null : Number(value),
        purchasePrice: price.trim() === "" ? null : Number(price),
        purchaseDate: acquired || null,
        offloadedDate: offloadedDate || null,
        ...(isPurgatory ? { purgatoryDate: purgatoryDate || null } : {}),
        description: notes.trim(),
      }),
    });
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed to update item.");
      return;
    }
    const data = await res.json();
    onSaved(data.item as Item);
    onClose();
  };

  const uploadPhoto = async (file: File) => {
    setPhotoBusy(true);
    setError(null);
    try {
      const compressed = await compressImage(file, { maxWidth: 1600, maxHeight: 1600, quality: 0.82 });
      const fd = new FormData();
      fd.append("photo", compressed);
      const res = await call(`/api/items/${item.id}/photo`, { method: "POST", body: fd });
      if (!res) return;
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Photo upload failed.");
        return;
      }
      const data = await res.json();
      setPhotoPath(data.photoPath ?? null);
      if (data.item) onSaved(data.item as Item);
    } catch {
      setError("Could not process that image.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    setError(null);
    const res = await call(`/api/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photoPath: null }),
    });
    setPhotoBusy(false);
    if (!res) return;
    if (!res.ok) {
      setError("Could not remove the photo.");
      return;
    }
    setPhotoPath(null);
    const data = await res.json();
    if (data.item) onSaved(data.item as Item);
  };

  const duplicate = async () => {
    setActionBusy(true);
    setError(null);
    const res = await call(`/api/items/${item.id}/duplicate`, { method: "POST" });
    setActionBusy(false);
    if (!res) return;
    if (!res.ok) {
      setError("Failed to duplicate item.");
      return;
    }
    const data = await res.json();
    if (data.item) onDuplicated?.(data.item as Item);
    onClose();
  };

  const moveToPurgatory = async () => {
    setActionBusy(true);
    setError(null);
    const res = await call(`/api/items/${item.id}/purgatory`, { method: "POST" });
    setActionBusy(false);
    if (!res) return;
    if (!res.ok) {
      setError("Failed to move item to Purgatory.");
      return;
    }
    const id = item.id;
    const label = item.name;
    onRemoved(id, "purgatory");
    onClose();
    showUndoToast({
      message: `Moved "${label}" to Purgatory`,
      onUndo: async () => {
        await fetch(`/api/items/${id}/purgatory`, { method: "DELETE" });
        router.refresh();
      },
    });
  };

  const restore = async () => {
    setActionBusy(true);
    setError(null);
    const id = item.id;
    const label = item.name;
    const originalPurgatoryDate = item.purgatoryDate ?? null;
    const res = await call(
      isPurgatory ? `/api/items/${id}/purgatory` : `/api/items/${id}`,
      { method: isPurgatory ? "DELETE" : "PUT" }
    );
    setActionBusy(false);
    if (!res) return;
    if (!res.ok) {
      setError("Failed to restore item.");
      return;
    }
    onRemoved(id, "restored");
    onClose();
    if (isPurgatory) {
      showUndoToast({
        message: `Restored "${label}" to inventory`,
        onUndo: async () => {
          await fetch(`/api/items/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "purgatory", purgatoryDate: originalPurgatoryDate }),
          });
          router.refresh();
        },
      });
    }
  };

  const remove = async () => {
    setActionBusy(true);
    setError(null);
    const res = await call(`/api/items/${item.id}`, { method: "DELETE" });
    setActionBusy(false);
    setConfirmDelete(false);
    if (!res) return;
    if (!res.ok && res.status !== 404) {
      setError("Failed to delete item.");
      return;
    }
    onRemoved(item.id, "deleted");
    onClose();
    router.refresh();
  };

  const categoryChoices = userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES;
  const offloadLabel = isOffloaded ? "Date offloaded" : "Planned replacement / Est. EOL";
  // The full item page sends the visitor back here, filters intact.
  const query = searchParams.toString();
  const returnTo = query ? `${pathname}?${query}` : pathname;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-drawer-title"
    >
      <form
        onSubmit={save}
        onKeyDown={handleFormQuickSave}
        className="animate-rise flex h-full w-full flex-col bg-card shadow-xl sm:max-w-md sm:border-l sm:border-line"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id="item-drawer-title" className="display truncate text-xl">
              Edit item
            </h2>
            <Link
              href={`/items/${item.id}?returnTo=${encodeURIComponent(returnTo)}`}
              className="inline-flex items-center gap-1 text-xs text-muted underline transition-colors hover:text-accent"
            >
              View full item page
              <IconArrowRight aria-hidden="true" />
            </Link>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-wash hover:text-ink"
          >
            <IconX width={18} height={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error ? (
            <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
              {error}
            </div>
          ) : null}

          {/* Photo */}
          <div className="flex items-center gap-3">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-line bg-wash">
              <ItemPhoto src={photoPath ? `/api/photos/${photoPath}` : null} alt={item.name} />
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
                  if (f) void uploadPhoto(f);
                }}
              />
              <button
                type="button"
                className="btn-secondary text-xs py-1.5 px-3"
                onClick={() => fileRef.current?.click()}
                disabled={photoBusy}
              >
                {photoBusy ? "Working…" : photoPath ? "Replace photo" : "Add photo"}
              </button>
              {photoPath ? (
                <button
                  type="button"
                  className="text-xs text-muted underline hover:text-danger"
                  onClick={removePhoto}
                  disabled={photoBusy}
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="drawer-name">Name *</label>
              <input
                ref={nameRef}
                id="drawer-name"
                className="input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="drawer-brand">Brand</label>
              <input
                id="drawer-brand"
                className="input"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="drawer-cat">Category</label>
              <select
                id="drawer-cat"
                className="input"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setSubcategory("");
                }}
              >
                {(categoryChoices.includes(category) ? categoryChoices : [category, ...categoryChoices]).map((c) => (
                  <option key={c} value={c}>
                    {formatCategory(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="drawer-subcat">Subcategory</label>
              <select
                id="drawer-subcat"
                className="input"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
              >
                <option value="">None</option>
                {subOptions(category, subcategory).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="drawer-quality">Quality</label>
              <select
                id="drawer-quality"
                className="input"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
              >
                <option value="">— None —</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="drawer-usage">Usage</label>
              <select
                id="drawer-usage"
                className="input"
                value={usage}
                onChange={(e) => setUsage(e.target.value as Usage)}
              >
                <option value="daily">Heavy</option>
                <option value="monthly">Occasional</option>
                <option value="rare">Rare</option>
                <option value="seasonal">Seasonal</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="drawer-paid">Paid ({currencySymbol})</label>
              <input
                id="drawer-paid"
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="drawer-value">Value ({currencySymbol})</label>
              <input
                id="drawer-value"
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <div className="col-span-2">
              <label className="label" htmlFor="drawer-location">Location</label>
              <input
                id="drawer-location"
                className="input"
                placeholder="e.g. Hall closet, Garage shelf"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="drawer-acquired">Acquired</label>
              <input
                id="drawer-acquired"
                type="date"
                className="input"
                value={acquired}
                onChange={(e) => setAcquired(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="drawer-offloaded">{offloadLabel}</label>
              <input
                id="drawer-offloaded"
                type="date"
                className="input"
                value={offloadedDate}
                onChange={(e) => setOffloadedDate(e.target.value)}
              />
            </div>
            {isPurgatory ? (
              <div className="col-span-2">
                <label className="label" htmlFor="drawer-purgatory">Added to Purgatory</label>
                <input
                  id="drawer-purgatory"
                  type="date"
                  className="input"
                  value={purgatoryDate}
                  onChange={(e) => setPurgatoryDate(e.target.value)}
                />
              </div>
            ) : null}
            <div className="col-span-2">
              <label className="label" htmlFor="drawer-notes">Notes</label>
              <textarea
                id="drawer-notes"
                rows={3}
                className="input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t border-line bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={duplicate}
              disabled={actionBusy || busy}
              className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <IconCopy width={14} height={14} />
              Duplicate
            </button>
            {item.status === "owned" ? (
              <button
                type="button"
                onClick={moveToPurgatory}
                disabled={actionBusy || busy}
                className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-clay hover:bg-clay-soft"
              >
                <IconFlame width={14} height={14} />
                Purgatory
              </button>
            ) : (
              <button
                type="button"
                onClick={restore}
                disabled={actionBusy || busy}
                className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <IconUndo width={14} height={14} />
                Restore
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={actionBusy || busy}
              className="btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <IconTrash width={14} height={14} />
              Delete
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary px-3.5 py-2 text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
              title="Save changes (⌘+Enter / Ctrl+Enter)"
            >
              {busy ? "Saving…" : "Save changes"}
              <kbd className="ml-1 hidden items-center rounded border border-brand-fg/25 bg-brand-fg/10 px-1 py-0.5 font-sans text-[10px] opacity-90 sm:inline-flex">
                ⌘↵
              </kbd>
            </button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete item permanently?"
        message={
          <>
            Are you sure you want to delete <strong className="text-ink">{item.name}</strong>? It will be
            completely removed as if it was made by mistake, and won&apos;t count as sold, offloaded, or kept.
          </>
        }
        confirmLabel="Delete permanently"
        busy={actionBusy}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
