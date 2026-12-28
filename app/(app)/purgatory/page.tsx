import { Suspense } from "react";
import { getCachedItems } from "@/lib/queries";
import { listUserCategories } from "@/lib/db";
import { isPurgatoryItem } from "@/lib/domain";
import { requireUser } from "@/lib/auth";
import PurgatoryClient from "./PurgatoryClient";

export const dynamic = "force-dynamic";

export default async function PurgatoryPage() {
  const user = await requireUser("/purgatory");
  const allItems = getCachedItems(user.id);
  const purgatoryItems = allItems.filter(isPurgatoryItem);

  return (
    <Suspense fallback={null}>
      <PurgatoryClient initialItems={purgatoryItems} initialCategories={listUserCategories(user.id)} />
    </Suspense>
  );
}
