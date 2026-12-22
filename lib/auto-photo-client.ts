import type { Item } from "@/lib/db";

/** Ask the server to find a photo. Never throws; null means nothing changed. */
export async function requestAutoPhoto(itemId: number): Promise<Item | null> {
  try {
    const res = await fetch(`/api/items/${itemId}/auto-photo`, { method: "POST" });
    if (!res.ok) return null;
    const data = (await res.json()) as { item?: Item };
    return data.item ?? null;
  } catch {
    return null;
  }
}
