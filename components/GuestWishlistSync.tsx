"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  GUEST_AVOIDED_KEY,
  GUEST_WISHLIST_KEY,
  parseGuestAvoided,
  parseGuestItems,
} from "@/lib/guest-wishlist";

/** Imports wishlist & avoided items a visitor added before signing up, then clears them. */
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
    let rawAvoided: string | null = null;
    try {
      rawItems = localStorage.getItem(GUEST_WISHLIST_KEY);
      rawAvoided = localStorage.getItem(GUEST_AVOIDED_KEY);
    } catch {
      return;
    }
    const items = parseGuestItems(rawItems);
    const avoided = parseGuestAvoided(rawAvoided);
    if (items.length === 0 && avoided.length === 0) {
      if (rawItems) localStorage.removeItem(GUEST_WISHLIST_KEY);
      if (rawAvoided) localStorage.removeItem(GUEST_AVOIDED_KEY);
      return;
    }
    // Clear first so a double-mount can't import twice.
    localStorage.removeItem(GUEST_WISHLIST_KEY);
    localStorage.removeItem(GUEST_AVOIDED_KEY);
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
      for (const av of avoided) {
        await fetch("/api/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: av.name,
            price: av.price,
            avoided: true,
          }),
        }).catch(() => {});
      }
      router.refresh();
    })();
  }, [router]);
  return null;
}
