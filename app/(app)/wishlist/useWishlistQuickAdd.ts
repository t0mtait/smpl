"use client";

import { useEffect, useRef, useState } from "react";
import type { WishlistItem } from "@/lib/db";
import { sanitizeExternalUrl } from "@/lib/domain";
import { shouldAutoSelectInput } from "@/lib/device";
import type { WishlistQuickAddDetails } from "./WishlistQuickAdd";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";

const EMPTY_DETAILS: WishlistQuickAddDetails = {
  category: "misc",
  subcategory: "",
  url: "",
  notes: "",
  priority: 50,
  cooldownDays: "30",
};

/** Quick add: the one-line bar plus the collapsible "More details" panel. */
export function useWishlistQuickAdd(onAdded: (item: WishlistItem) => void) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [addName, setAddName] = useState("");
  const [addPrice, setAddPrice] = useState("");
  const [addDetails, setAddDetails] = useState<WishlistQuickAddDetails>(EMPTY_DETAILS);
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

  // Focus the name field when the "More details" panel opens, but only on
  // devices where that does not pop up an on-screen keyboard.
  useEffect(() => {
    if (!showAddForm) return;
    if (addNameRef.current && shouldAutoSelectInput()) {
      addNameRef.current.focus();
      addNameRef.current.select();
    }
  }, [showAddForm]);

  // Submit the one-line quick add, or the full form when "More details" is open.
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = addName.trim();
    if (!name || addBusy) return;
    setAddBusy(true);
    setAddError(null);

    try {
      const price = addPrice.trim() === "" ? null : Number(addPrice);
      const body = showAddForm
        ? {
            name,
            category: addDetails.category.trim() || "misc",
            subcategory: addDetails.subcategory.trim(),
            price,
            url: addDetails.url.trim(),
            notes: addDetails.notes.trim(),
            priority: addDetails.priority,
            cooldownDays: Number(addDetails.cooldownDays) || DEFAULT_COOLDOWN_DAYS,
          }
        : { name, price };

      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAddError(data.error ?? "Failed to save item.");
        setAddBusy(false);
        return;
      }

      const data = await res.json();
      setAddName("");
      setAddPrice("");
      if (showAddForm) {
        setAddDetails(EMPTY_DETAILS);
        setShowAddForm(false);
      }
      setAddBusy(false);
      onAdded(data.item as WishlistItem);
    } catch {
      setAddError("Network error. Try again.");
      setAddBusy(false);
    }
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
    addBusy,
    addError,
    addNameRef,
    handleAddSubmit,
  };
}
