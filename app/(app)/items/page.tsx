import { Suspense } from "react";
import { listItems, listUserCategories } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import ItemsClient from "./ItemsClient";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const user = await requireUser("/items");
  const allItems = listItems(user.id);
  const activeItems = allItems.filter((item) => {
    const isOffloaded =
      item.status === "sold" ||
      item.status === "donated" ||
      item.status === "disposed" ||
      item.status === "closed" ||
      item.status === "offloaded" ||
      Boolean(item.offloadedDate && item.status !== "owned");
    const isPurgatory =
      item.status === "purgatory" ||
      Boolean(item.purgatoryDate && item.status !== "owned");
    return !isOffloaded && !isPurgatory && item.status === "owned";
  });
  const categories = listUserCategories(user.id);

  return (
    <Suspense fallback={null}>
      <ItemsClient initialItems={activeItems} initialCategories={categories} />
    </Suspense>
  );
}
