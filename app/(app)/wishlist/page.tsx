import { requireUser } from "@/lib/auth";
import { listUserCategories } from "@/lib/db";
import { getCachedWishlist } from "@/lib/queries";
import WishlistClient from "./WishlistClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Wishlist",
  description: "Intentional purchases and cooldown list.",
};

export default async function WishlistPage() {
  const user = await requireUser("/wishlist");
  const wishlistItems = getCachedWishlist(user.id);
  return (
    <WishlistClient
      currency={user.currency || "USD"}
      initialItems={wishlistItems}
      initialCategories={listUserCategories(user.id)}
    />
  );
}
