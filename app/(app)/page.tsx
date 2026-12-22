import Link from "next/link";
import { buildCategoryHierarchy } from "@/lib/stats";
import { requireUser } from "@/lib/auth";
import { getCachedItems, getCachedStats } from "@/lib/queries";
import { isActiveOwnedItem } from "@/lib/domain";
import { PossessionsOverTimeChart } from "@/components/PossessionsOverTimeChart";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";
import { IconArrowRight } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getCachedStats(user.id);
  const allItems = getCachedItems(user.id);
  const categoryHierarchy = buildCategoryHierarchy(allItems.filter(isActiveOwnedItem));
  const currency = user.currency || "USD";

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:h-[calc(100dvh-6rem)] lg:min-h-[440px] lg:grid-rows-[minmax(0,1fr)] items-stretch">
      {/* ---------------- Left Column: 2 Equal-Height Quarterly Charts ---------------- */}
      <div className="grid grid-rows-2 gap-4 h-full min-h-0">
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
      <section className="card flex flex-col p-4 sm:p-5 h-full min-h-0">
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
  );
}
