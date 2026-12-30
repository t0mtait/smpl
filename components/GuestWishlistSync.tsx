"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  GUEST_WISHLIST_KEY,
  parseGuestItems,
} from "@/lib/guest-wishlist";

/** Imports wishlist items a visitor added before signing up, then clears them. */
export default function GuestWishlistSync() {
  const router = useRouter();
  useEffect(() => {
    try {
      if (!sessionStorage.getItem("smpl_active_visit")) {
        sessionStorage.setItem("smpl_active_visit", "1");
        fetch("/api/analytics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ event: "active_visit" }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      /* ignore */
    }
    let rawItems: string | null = null;
    try {
      rawItems = localStorage.getItem(GUEST_WISHLIST_KEY);
    } catch {
      return;
    }
    const items = parseGuestItems(rawItems);
    if (items.length === 0) {
      if (rawItems) localStorage.removeItem(GUEST_WISHLIST_KEY);
      return;
    }
    // Clear first so a double-mount can't import twice.
    localStorage.removeItem(GUEST_WISHLIST_KEY);
    (async () => {
      for (const it of items) {
        await fetch("/api/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: it.name,
            price: it.price,
            cooldownDays: it.cooldownDays,
            notes: "Added before signing up",
          }),
        }).catch(() => {});
      }
      router.refresh();
    })();
  }, [router]);
  return null;
}
