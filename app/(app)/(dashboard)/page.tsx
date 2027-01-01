import { buildCategoryHierarchy, computeDashboardTiles } from "@/lib/stats";
import { requireUser } from "@/lib/auth";
import { getCachedItems, getCachedStats } from "@/lib/queries";
import { isActiveOwnedItem } from "@/lib/domain";
import { PossessionsOverTimeChart } from "@/components/PossessionsOverTimeChart";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";
import { DashboardTiles } from "@/components/DashboardTiles";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getCachedStats(user.id);
  const allItems = getCachedItems(user.id);
  const categoryHierarchy = buildCategoryHierarchy(allItems.filter(isActiveOwnedItem));
  const currency = user.currency || "USD";
  const tiles = computeDashboardTiles(allItems, user.timezone);

  return (
    <div className="grid gap-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[440px] lg:grid-rows-[auto_minmax(0,560px)] lg:content-center">
      <DashboardTiles tiles={tiles} />
      {/* The tiles stretch to the row. With h-full, Safari gives the category tile no height on phones. */}
      <div className="grid min-h-0 items-stretch gap-4 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
        <section className="card flex min-h-0 flex-col p-4 sm:p-5">
          <PossessionsOverTimeChart data={stats.quarterlyChange} currency={currency} />
        </section>
        <section className="card flex min-h-0 flex-col p-4 sm:p-5">
          <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={currency} />
        </section>
      </div>
    </div>
  );
}
