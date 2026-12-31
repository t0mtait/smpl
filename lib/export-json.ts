/**
 * The JSON export. POST /api/import/backup reads it back (see lib/restore.ts),
 * so change the two together.
 */
import {
  getAvoidedTotals,
  listAvoidedWishlistItems,
  listCategoryIcons,
  listDecisions,
  listDisposals,
  listItems,
  listUserCategories,
  listWishlist,
  type User,
} from "./db.ts";
import { EXPORT_FORMAT, EXPORT_VERSION } from "./export-format.ts";


export function photoUrl(photoPath: string | null | undefined): string | null {
  if (!photoPath) return null;
  const name = photoPath.split("/").pop();
  return name ? `/api/photos/${encodeURIComponent(name)}` : null;
}

export function buildJsonExport(user: User): string {
  const items = listItems(user.id);
  return JSON.stringify(
    {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      user: { name: user.name, email: user.email, avatarUrl: photoUrl(user.avatarPath) },
      items,
      wishlist: listWishlist(user.id),
      wishlistAvoided: listAvoidedWishlistItems(user.id),
      avoidedTotals: getAvoidedTotals(user.id),
      decisions: listDecisions(user.id),
      disposals: listDisposals(user.id),
      categories: listUserCategories(user.id),
      categoryIcons: listCategoryIcons(user.id).map((icon) => ({ ...icon, url: photoUrl(icon.photoPath) })),
      photos: items
        .filter((i) => i.photoPath)
        .map((i) => ({ itemId: i.id, path: i.photoPath, url: photoUrl(i.photoPath) })),
    },
    null,
    2
  );
}
