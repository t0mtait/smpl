import Link from "next/link";
import { buildCategoryHierarchy } from "@/lib/stats";
import { requireUser } from "@/lib/auth";
import { getCachedAvoided, getCachedItems, getCachedStats, getCachedWishlist } from "@/lib/queries";
import { isActiveOwnedItem, isPurgatoryItem, isWishlistReady } from "@/lib/domain";
import { daysSinceDate } from "@/lib/dates";
import { DashboardActionStrip } from "@/components/DashboardActionStrip";
import { PossessionsOverTimeChart } from "@/components/PossessionsOverTimeChart";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";
import { IconArrowRight } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getCachedStats(user.id);
  const allItems = getCachedItems(user.id);
  const categoryHierarchy = buildCategoryHierarchy(allItems.filter(isActiveOwnedItem));
  const readyItems = getCachedWishlist(user.id).filter(isWishlistReady);
  const wishlistReady = readyItems.length;
  const topReadyItem = readyItems[0]
    ? { name: readyItems[0].name, price: readyItems[0].price ?? null }
    : null;
  const avoided = getCachedAvoided(user.id);
  const purgatoryStale = allItems.filter(
    (i) => isPurgatoryItem(i) && (daysSinceDate(i.purgatoryDate) ?? 0) >= 30,
  ).length;
  const currency = user.currency || "USD";

  return (
    <div className="space-y-4">
    <DashboardActionStrip
      wishlistReady={wishlistReady}
      topReadyItem={topReadyItem}
      purgatoryStale={purgatoryStale}
      avoidedTotal={avoided.total}
      avoidedCount={avoided.count}
      currency={currency}
      totalItems={allItems.length}
      shareStats={{
        ownedCount: stats.ownedItems,
        totalOffloaded: stats.closedItems,
        totalRecovered: stats.lifetimeSalesEarnings,
        soldCount: stats.soldItems,
        donatedCount: stats.donatedItems,
        disposedCount: stats.disposedItems,
        currency,
      }}
    />
    <div className="grid gap-4 lg:grid-cols-2 lg:min-h-[calc(100vh-8.5rem)] items-stretch">
      {/* ---------------- Left Column: 2 Equal-Height Quarterly Charts ---------------- */}
      <div className="grid grid-rows-2 gap-4 h-full">
        {/* 1. Quarterly possession count */}
        <section className="card flex flex-col p-3.5 sm:p-4 h-full min-h-0">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <h2 className="display text-base sm:text-lg">Quarterly possession count</h2>
          </div>
          <div className="flex-1 flex flex-col justify-center min-h-0">
            <PossessionsOverTimeChart
              data={stats.quarterlyChange}
              currency={currency}
              metric="count"
            />
          </div>
        </section>

        {/* 2. Quarterly total value */}
        <section className="card flex flex-col p-3.5 sm:p-4 h-full min-h-0">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <h2 className="display text-base sm:text-lg">Quarterly total value</h2>
          </div>
          <div className="flex-1 flex flex-col justify-center min-h-0">
            <PossessionsOverTimeChart
              data={stats.quarterlyChange}
              currency={currency}
              metric="value"
            />
          </div>
        </section>
      </div>

      {/* ---------------- Right Column: Categorical Hierarchy ---------------- */}
      <section className="card flex flex-col p-4 sm:p-5 h-full">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="display text-lg">Items by category</h2>
          <Link
            href="/items?sort=category"
            className="inline-flex items-center gap-1 text-xs text-muted hover:text-accent font-medium transition-colors shrink-0"
            title="View all items sorted by category"
          >
            View all
            <IconArrowRight aria-hidden="true" />
          </Link>
        </div>
        <div className="flex-1 flex flex-col min-h-0">
          <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={currency} />
        </div>
      </section>
    </div>
    </div>
  );
}
