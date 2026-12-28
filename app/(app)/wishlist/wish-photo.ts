import type { WishlistItem } from "@/lib/db";
import { itemPhotoForm } from "@/lib/image-compression";

/** Compress and upload a wish's photo. Never throws. */
export async function uploadWishPhoto(id: number, file: File): Promise<{ item: WishlistItem } | { error: string }> {
  let form: FormData;
  try {
    form = await itemPhotoForm(file);
  } catch {
    return { error: "Could not process that image." };
  }
  let res: Response;
  try {
    res = await fetch(`/api/wishlist/${id}/photo`, { method: "POST", body: form });
  } catch {
    return { error: "Network error. Try again." };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.item) return { error: data.error ?? "Photo upload failed." };
  return { item: data.item as WishlistItem };
}
