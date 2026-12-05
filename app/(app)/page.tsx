import Link from "next/link";
import { buildCategoryHierarchy, getStats } from "@/lib/stats";
import { listItems } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { QuarterlyChangeChart } from "@/components/ui";
import { PossessionsOverTimeChart } from "@/components/PossessionsOverTimeChart";
import { MonthlyEarningsChart } from "@/components/MonthlyEarningsChart";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getStats(user.id);
  const allItems = listItems(user.id);
  const categoryHierarchy = buildCategoryHierarchy(allItems);
  const currency = user.currency || "USD";

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:min-h-[calc(100vh-8.5rem)] items-stretch">
      {/* ---------------- Left Column: 3 Equal-Height Charts ---------------- */}
      <div className="grid grid-rows-3 gap-4 h-full">
        {/* 1. Quarterly growth */}
        <section className="card flex flex-col p-3.5 sm:p-4 h-full min-h-0">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <h2 className="display text-base sm:text-lg">Quarterly growth</h2>
          </div>
          <div className="flex-1 flex flex-col justify-center min-h-0">
            <QuarterlyChangeChart data={stats.quarterlyChange} />
          </div>
        </section>

        {/* 2. Possessions over time */}
        <section className="card flex flex-col p-3.5 sm:p-4 h-full min-h-0">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <h2 className="display text-base sm:text-lg">Possessions over time</h2>
          </div>
          <div className="flex-1 flex flex-col justify-center min-h-0">
            <PossessionsOverTimeChart data={stats.quarterlyChange} currency={currency} />
          </div>
        </section>

        {/* 3. Monthly sales earnings */}
        <section className="card flex flex-col p-3.5 sm:p-4 h-full min-h-0">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <h2 className="display text-base sm:text-lg">Monthly sales earnings</h2>
            <Link
              href="/offloaded"
              className="text-xs text-muted hover:text-accent font-medium transition-colors shrink-0"
            >
              Offloaded →
            </Link>
          </div>
          <div className="flex-1 flex flex-col justify-center min-h-0">
            <MonthlyEarningsChart data={stats.earningsByMonth} currency={currency} />
          </div>
        </section>
      </div>

      {/* ---------------- Right Column: Categorical Hierarchy ---------------- */}
      <section className="card flex flex-col p-4 sm:p-5 h-full">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="display text-lg">Items by category</h2>
          <Link
            href="/items?sort=category"
            className="text-xs text-muted hover:text-accent font-medium transition-colors shrink-0"
            title="View all items sorted by category"
          >
            View all →
          </Link>
        </div>
        <div className="flex-1 flex flex-col min-h-0">
          <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={currency} />
        </div>
      </section>
    </div>
  );
}
