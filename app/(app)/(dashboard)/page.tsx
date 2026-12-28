import { buildCategoryHierarchy } from "@/lib/stats";
import { requireUser } from "@/lib/auth";
import { getCachedItems, getCachedStats } from "@/lib/queries";
import { isActiveOwnedItem } from "@/lib/domain";
import { PossessionsOverTimeChart } from "@/components/PossessionsOverTimeChart";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getCachedStats(user.id);
  const allItems = getCachedItems(user.id);
  const categoryHierarchy = buildCategoryHierarchy(allItems.filter(isActiveOwnedItem));
  const currency = user.currency || "USD";

  return (
    <div className="grid items-stretch gap-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[440px] lg:grid-cols-2 lg:grid-rows-[minmax(0,560px)] lg:content-center">
      <section className="card flex h-full min-h-0 flex-col p-4 sm:p-5">
        <PossessionsOverTimeChart data={stats.quarterlyChange} currency={currency} />
      </section>
      <section className="card flex h-full min-h-0 flex-col p-4 sm:p-5">
        <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={currency} />
      </section>
    </div>
  );
}
