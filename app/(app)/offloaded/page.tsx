import { getCachedDisposals, getCachedItems } from "@/lib/queries";
import { listUserCategories } from "@/lib/db";
import { isOffloadedItem } from "@/lib/domain";
import { requireUser } from "@/lib/auth";
import { currentQuarterIn } from "@/lib/dates";
import OffloadedClient from "./OffloadedClient";

export const dynamic = "force-dynamic";

export default async function OffloadedPage({
  searchParams,
}: {
  searchParams?: Promise<{ quarter?: string }>;
}) {
  const user = await requireUser("/offloaded");
  const allItems = getCachedItems(user.id);
  const offloadedItems = allItems.filter(isOffloadedItem);

  // Sale proceeds live on the disposal record, not on the item's
  // currentValue — the same source the dashboard totals use.
  const saleAmounts: Record<number, number> = {};
  const disposalDates: Record<number, string> = {};
  for (const d of getCachedDisposals(user.id)) {
    if (d.disposition === "sold" && d.amount !== null) {
      saleAmounts[d.itemId] = (saleAmounts[d.itemId] ?? 0) + d.amount;
    }
    if (!disposalDates[d.itemId] && d.disposedAt) {
      disposalDates[d.itemId] = d.disposedAt;
    }
  }

  const sp = (await searchParams) ?? {};
  const initialQuarterFilter = sp.quarter === "this_quarter" ? "this_quarter" : "all";

  return (
    <OffloadedClient
      initialItems={offloadedItems}
      initialCategories={listUserCategories(user.id)}
      saleAmounts={saleAmounts}
      disposalDates={disposalDates}
      currentQuarterLabel={currentQuarterIn(user.timezone)}
      initialQuarterFilter={initialQuarterFilter}
    />
  );
}
