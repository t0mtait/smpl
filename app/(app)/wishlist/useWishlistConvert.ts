"use client";

import { useState } from "react";
import type { WishlistItem } from "@/lib/db";
import { requestAutoPhoto } from "@/lib/auto-photo-client";
import { useWrites } from "@/components/WritesProvider";
import type { WishlistActions } from "./useWishlistActions";

/** Buying a wishlist item: the confirm modal's state, the request and the notice. */
export function useWishlistConvert(actions: WishlistActions) {
  const writes = useWrites();
  const [convertingItem, setConvertingItem] = useState<WishlistItem | null>(null);
  const [convertPrice, setConvertPrice] = useState("");
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertedNotice, setConvertedNotice] = useState<{ name: string; id: number } | null>(null);

  // Start conversion to inventory
  const openConvert = (item: WishlistItem) => {
    setConvertingItem(item);
    setConvertPrice(item.price === null ? "" : String(item.price));
    setConvertError(null);
  };

  // Confirm conversion
  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingItem) return;
    const wish = convertingItem;
    setConvertingItem(null);
    const bought = await actions.convert(wish, convertPrice.trim() === "" ? null : Number(convertPrice), (error) => {
      // Ask again with the reason, unless another purchase is being confirmed.
      setConvertingItem((current) => current ?? wish);
      setConvertError(error);
    });
    if (!bought) return;
    setConvertedNotice({ name: wish.name, id: bought.id });
    if (await requestAutoPhoto(bought.id)) writes.invalidate();
  };

  return {
    convertingItem,
    setConvertingItem,
    convertPrice,
    setConvertPrice,
    convertError,
    convertedNotice,
    openConvert,
    handleConvertSubmit,
  };
}
