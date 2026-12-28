"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { Item } from "@/lib/db";
import { CATEGORIES, formatCategory, getCurrencySymbol } from "@/lib/format";
import { isOffloadedItem } from "@/lib/domain";
import { compressImage } from "@/lib/image-compression";
import { shouldAutoSelectInput } from "@/lib/device";
import { useUserCategories, type UserCategoryGroup } from "@/components/useUserCategories";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EditorSheet } from "@/components/EditorSheet";
import { ItemPhoto } from "@/components/ui";
import { PhotoCredit } from "@/components/PhotoCredit";
import { PasteImageButton } from "@/components/PasteImageButton";
import { useImagePaste } from "@/components/useImagePaste";
import type { ItemActions } from "@/components/useItemActions";
import { IconArrowRight, IconCheck, IconCopy, IconFlame, IconTrash, IconUndo } from "@/components/icons";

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
  /** Open again after a failed save, with what the person typed still in place. */
  onReopen: (item: Item) => void;
  /** The list page's actions. Closing does not wait for them. */
  actions: ItemActions;
  initialCategories: UserCategoryGroup[];
  /** Ask how the item left. Shown for items in Purgatory. */
  onOffload?: (item: Item) => void;
}

/**
 * One editor for every item list (Inventory, Purgatory, Offloaded).
 * Slide-over on desktop, full-height sheet on mobile. Edits every field,
 * including the photo and where the item lives.
 */
export function ItemEditorDrawer({
  item,
  onClose,
  onReopen,
  actions,
  initialCategories,
  onOffload,
}: ItemEditorDrawerProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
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
  // Credit for an automatic photo; empty once the user replaces or removes it.
  const [photoCredit, setPhotoCredit] = useState({ text: "", url: "" });

  const [photoBusy, setPhotoBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isPurgatory = item?.status === "purgatory";
  const isOffloaded = item ? isOffloadedItem(item) : false;
  const itemId = item?.id ?? null;

  // The fields keep the last opened item's text after closing. That is what a
  // failed save shows again, as long as no other item was opened since.
  const fieldsFor = useRef<number | null>(null);
  const openId = useRef<number | null>(null);
  const failedSave = useRef<string | null>(null);

  // Load the item's fields whenever a different item is opened.
  useEffect(() => {
    openId.current = itemId;
    if (!item) return;
    const failure = failedSave.current;
    failedSave.current = null;
    if (failure) return setError(failure);
    fieldsFor.current = item.id;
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
    setPhotoCredit(
      item.photoSource === "auto" ? { text: item.photoCredit, url: item.photoCreditUrl } : { text: "", url: "" }
    );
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

  // uploadPhoto needs a loaded item, so the paste hook reaches it through a ref.
  const uploadRef = useRef<(file: File) => void>(() => {});
  useImagePaste(Boolean(item) && !confirmDelete && !photoBusy, (file) => uploadRef.current(file));

  if (!item) return null;

  const call = async (url: string, init: RequestInit): Promise<Response | null> => {
    try {
      return await fetch(url, init);
    } catch {
      setError("Network error. Try again.");
      return null;
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const saving = item;
    void actions.save(
      saving.id,
      {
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
      },
      {
        findPhoto: true,
        failed: (message) => {
          if (openId.current !== null || fieldsFor.current !== saving.id) {
            return actions.report(`“${saving.name}”: ${message}`);
          }
          failedSave.current = message;
          onReopen(saving);
        },
      }
    );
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
      setPhotoCredit({ text: "", url: "" });
      if (data.item) actions.merge(data.item as Item);
    } catch {
      setError("Could not process that image.");
    } finally {
      setPhotoBusy(false);
    }
  };

  uploadRef.current = (file) => void uploadPhoto(file);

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
    setPhotoCredit({ text: "", url: "" });
    const data = await res.json();
    if (data.item) actions.merge(data.item as Item);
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
    if (data.item) actions.add(data.item as Item);
    onClose();
  };

  // Close first, so the undo toast is not hidden behind the sheet.
  const closeThen = (action: (item: Item) => void) => () => {
    setConfirmDelete(false);
    onClose();
    action(item);
  };

  const categoryChoices = userCategories.length > 0 ? userCategories.map((u) => u.category) : CATEGORIES;
  const offloadLabel = isOffloaded ? "Date offloaded" : "Planned replacement / Est. EOL";
  // The full item page sends the visitor back here, filters intact.
  const query = searchParams.toString();
  const returnTo = query ? `${pathname}?${query}` : pathname;

  return (
    <EditorSheet
      title="Edit item"
      subtitle={
        <Link
          href={`/items/${item.id}?returnTo=${encodeURIComponent(returnTo)}`}
          className="inline-flex items-center gap-1 text-xs text-muted underline transition-colors hover:text-accent"
        >
          View full item page
          <IconArrowRight aria-hidden="true" />
        </Link>
      }
      error={error}
      closeOnEscape={!confirmDelete}
      onClose={onClose}
      onSubmit={save}
      actions={
        <>
          <button
            type="button"
            onClick={duplicate}
            disabled={actionBusy}
            className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <IconCopy width={14} height={14} />
            Duplicate
          </button>
          {item.status === "owned" ? (
            <button
              type="button"
              onClick={closeThen(actions.toPurgatory)}
              disabled={actionBusy}
              className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-clay hover:bg-clay-soft"
            >
              <IconFlame width={14} height={14} />
              Purgatory
            </button>
          ) : (
            <button
              type="button"
              onClick={closeThen(actions.restore)}
              disabled={actionBusy}
              className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <IconUndo width={14} height={14} />
              Restore
            </button>
          )}
          {isPurgatory && onOffload ? (
            <button
              type="button"
              onClick={closeThen(onOffload)}
              disabled={actionBusy}
              className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-clay hover:bg-clay-soft"
            >
              <IconCheck width={14} height={14} />
              Offload
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={actionBusy}
            className="btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <IconTrash width={14} height={14} />
            Delete
          </button>
        </>
      }
      dialogs={
        <ConfirmDialog
          open={confirmDelete}
          title="Delete item?"
          message={
            <>
              Are you sure you want to delete <strong className="text-ink">{item.name}</strong>? It will be
              removed as if it was made by mistake, and won&apos;t count as sold, offloaded, or kept. You can restore it from Account for 30 days.
            </>
          }
          confirmLabel="Delete"
          onConfirm={closeThen(actions.remove)}
          onCancel={() => setConfirmDelete(false)}
        />
      }
    >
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
          <PasteImageButton onImage={(file) => void uploadPhoto(file)} onError={setError} disabled={photoBusy} />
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
          <span className="text-[11px] text-muted">or paste an image</span>
        </div>
      </div>

      {photoPath && photoCredit.text ? <PhotoCredit credit={photoCredit.text} url={photoCredit.url} /> : null}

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
    </EditorSheet>
  );
}
