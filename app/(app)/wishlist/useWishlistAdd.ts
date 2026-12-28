"use client";

import { useEffect, useRef, useState } from "react";
import type { WishlistItem } from "@/lib/db";
import { sanitizeExternalUrl } from "@/lib/domain";
import { shouldAutoSelectInput } from "@/lib/device";
import type { WishlistAddDetails } from "./WishlistAddForm";
import { uploadWishPhoto } from "./wish-photo";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";

const EMPTY_DETAILS: WishlistAddDetails = {
  category: "misc",
  subcategory: "",
  url: "",
  notes: "",
  priority: 50,
  cooldownDays: "30",
};

/** The form for a new wish. What is typed stays when the form is closed. */
export function useWishlistAdd(onAdded: (item: WishlistItem) => void, onError: (message: string) => void) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [addName, setAddName] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [addDetails, setAddDetails] = useState<WishlistAddDetails>(EMPTY_DETAILS);
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const addNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const preName = (sp.get("name") || sp.get("title") || "").trim();
      const prePrice = (sp.get("price") || "").trim();
      const preUrl = sanitizeExternalUrl((sp.get("url") || "").trim());
      const preNotes = (sp.get("notes") || sp.get("text") || "").trim();
      if (sp.get("add") === "1" || preName || preUrl) {
        if (preName) setAddName(preName.slice(0, 120));
        if (prePrice && Number.isFinite(Number(prePrice))) setAddPrice(prePrice);
        if (preUrl) setAddDetails((prev) => ({ ...prev, url: preUrl }));
        if (preNotes && preNotes !== preUrl) setAddDetails((prev) => ({ ...prev, notes: preNotes.slice(0, 500) }));
        setShowAddForm(true);
        window.history.replaceState({}, "", "/wishlist");
      }
    }
  }, []);

  const choosePhoto = (file: File | null) => {
    setPhoto(file ? { file, preview: URL.createObjectURL(file) } : null);
    setAddError(null);
  };

  // Release a preview when it is replaced, and on unmount.
  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.preview);
  }, [photo]);

  // Focus the name field when the form opens, but only on
  // devices where that does not pop up an on-screen keyboard.
  useEffect(() => {
    if (!showAddForm) return;
    if (addNameRef.current && shouldAutoSelectInput()) {
      addNameRef.current.focus();
      addNameRef.current.select();
    }
  }, [showAddForm]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = addName.trim();
    if (!name || addBusy) return;
    setAddBusy(true);
    setAddError(null);

    let item: WishlistItem;
    try {
      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category: addDetails.category.trim() || "misc",
          subcategory: addDetails.subcategory.trim(),
          price: addPrice.trim() === "" ? null : Number(addPrice),
          url: addDetails.url.trim(),
          notes: addDetails.notes.trim(),
          priority: addDetails.priority,
          cooldownDays: Number(addDetails.cooldownDays) || DEFAULT_COOLDOWN_DAYS,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAddError(data.error ?? "Failed to save item.");
        setAddBusy(false);
        return;
      }
      item = (await res.json()).item as WishlistItem;
    } catch {
      setAddError("Network error. Try again.");
      setAddBusy(false);
      return;
    }

    // The wish is saved from here on, with or without its photo.
    if (photo) {
      const uploaded = await uploadWishPhoto(item.id, photo.file);
      if ("error" in uploaded) onError(`“${item.name}” was added without its photo: ${uploaded.error}`);
      else item = uploaded.item;
    }
    onAdded(item);
    setAddName("");
    setAddPrice("");
    setAddDetails(EMPTY_DETAILS);
    setPhoto(null);
    setShowAddForm(false);
    setAddBusy(false);
  };

  return {
    showAddForm,
    setShowAddForm,
    addName,
    setAddName,
    addPrice,
    setAddPrice,
    addDetails,
    setAddDetails,
    photoPreview: photo?.preview ?? null,
    choosePhoto,
    addBusy,
    addError,
    setAddError,
    addNameRef,
    handleAddSubmit,
  };
}
