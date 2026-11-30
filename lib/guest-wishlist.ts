/**
 * Guest (no-signup) wishlist. The landing page lets a visitor try the
 * impulse cooldown before creating an account; the items live in
 * localStorage and are imported into the account on first sign-in.
 */
export const GUEST_WISHLIST_KEY = "smpl_guest_wishlist";
export const GUEST_AVOIDED_KEY = "smpl_guest_avoided";
export const MAX_GUEST_ITEMS = 25;

export interface GuestWishItem {
  name: string;
  price: number | null;
  cooldownDays: number;
  /** ISO timestamp the item was added. */
  addedAt: string;
}

export interface GuestAvoidedItem {
  name: string;
  price: number | null;
}

export function parseGuestItems(raw: string | null): GuestWishItem[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter((d) => d && typeof d.name === "string" && d.name.trim())
      .slice(0, MAX_GUEST_ITEMS)
      .map((d) => ({
        name: String(d.name).trim().slice(0, 120),
        price: typeof d.price === "number" && Number.isFinite(d.price) && d.price >= 0 ? d.price : null,
        cooldownDays:
          typeof d.cooldownDays === "number" && d.cooldownDays >= 1 && d.cooldownDays <= 3650
            ? Math.round(d.cooldownDays)
            : 30,
        addedAt: typeof d.addedAt === "string" ? d.addedAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function parseGuestAvoided(raw: string | null): GuestAvoidedItem[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter((d) => d && typeof d.name === "string" && d.name.trim())
      .slice(0, MAX_GUEST_ITEMS)
      .map((d) => ({
        name: String(d.name).trim().slice(0, 120),
        price: typeof d.price === "number" && Number.isFinite(d.price) && d.price >= 0 ? d.price : null,
      }));
  } catch {
    return [];
  }
}
