import { Suspense } from "react";
import { listUserCategories } from "@/lib/db";
import { getCachedItems } from "@/lib/queries";
import { isActiveOwnedItem } from "@/lib/domain";
import { requireUser } from "@/lib/auth";
import ItemsClient from "../ItemsClient";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const user = await requireUser("/items");
  const allItems = getCachedItems(user.id);
  const activeItems = allItems.filter(isActiveOwnedItem);
  const categories = listUserCategories(user.id);

  return (
    <Suspense fallback={null}>
      <ItemsClient initialItems={activeItems} initialCategories={categories} />
    </Suspense>
  );
}
