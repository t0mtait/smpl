import Link from "next/link";
import { buildCategoryHierarchy, getStats } from "@/lib/stats";
import { listItems } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { QuarterlyChangeChart } from "@/components/ui";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";
import { StatusDonut } from "@/components/StatusDonut";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getStats(user.id);
  const allItems = listItems(user.id);
  const purgatoryItems = allItems.filter((i) => i.status === "purgatory");
  const categoryHierarchy = buildCategoryHierarchy(allItems);

  const keptCount = Math.max(0, stats.ownedItems - purgatoryItems.length);
  const noReturnCount = stats.donatedItems + stats.disposedItems + stats.closedItems;
  const statusSlices = [
    { label: "Kept", value: keptCount, stroke: "stroke-accent", dot: "bg-accent" },
    { label: "In purgatory", value: purgatoryItems.length, stroke: "stroke-clay", dot: "bg-clay" },
    { label: "Offloaded (Return)", value: stats.soldItems, stroke: "stroke-ink", dot: "bg-ink" },
    { label: "Offloaded (No Return)", value: noReturnCount, stroke: "stroke-muted", dot: "bg-muted" },
  ];

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* ---------------- Status breakdown & Quarterly growth ---------------- */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="card flex flex-col justify-between p-3.5 sm:p-4 lg:col-span-4">
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <h2 className="display text-lg">Where your items stand</h2>
            <span className="text-[11px] text-muted">Hover or click</span>
          </div>
          <div className="my-auto">
            <StatusDonut slices={statusSlices} />
          </div>
        </section>

        <section className="card flex flex-col justify-between p-3.5 sm:p-4 lg:col-span-8">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h2 className="display text-lg">Quarterly growth</h2>
          </div>
          <div className="mt-auto">
            <QuarterlyChangeChart data={stats.quarterlyChange} />
          </div>
        </section>
      </div>

      {/* ---------------- Categorical Hierarchy ---------------- */}
      <section className="card p-3.5 sm:p-4">
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <h2 className="display text-lg">Items by category</h2>
          <Link
            href="/items?sort=category"
            className="text-xs text-muted hover:text-accent font-medium transition-colors shrink-0"
            title="View all items sorted by category"
          >
            View all →
          </Link>
        </div>
        <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={user.currency} />
      </section>
    </div>
  );
}
