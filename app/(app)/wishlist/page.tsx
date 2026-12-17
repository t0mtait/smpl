import { requireUser } from "@/lib/auth";
import { listUserCategories } from "@/lib/db";
import { getCachedAvoided, getCachedWishlist } from "@/lib/queries";
import WishlistClient from "./WishlistClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Wishlist",
  description: "Intentional purchases and cooldown list.",
};

export default async function WishlistPage() {
  const user = await requireUser("/wishlist");
  const wishlistItems = getCachedWishlist(user.id);
  const savedCount = wishlistItems.length;
  const initialSumCost = wishlistItems.reduce((acc, i) => acc + (i.price ?? 0), 0);
  return (
    <WishlistClient
      currency={user.currency || "USD"}
      initialSavedCount={savedCount}
      initialSumCost={initialSumCost}
      initialAvoided={getCachedAvoided(user.id)}
      initialItems={wishlistItems}
      initialCategories={listUserCategories(user.id)}
    />
  );
}
