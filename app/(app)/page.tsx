import Link from "next/link";
import { buildCategoryHierarchy, getStats } from "@/lib/stats";
import { listItems } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { QuarterlyChangeChart } from "@/components/ui";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = getStats(user.id);
  const allItems = listItems(user.id);
  const categoryHierarchy = buildCategoryHierarchy(allItems);

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:min-h-[calc(100vh-8.5rem)] items-stretch">
      {/* ---------------- Quarterly growth ---------------- */}
      <section className="card flex flex-col p-4 sm:p-5 h-full">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="display text-lg">Quarterly growth</h2>
        </div>
        <div className="flex-1 flex flex-col justify-center">
          <QuarterlyChangeChart data={stats.quarterlyChange} />
        </div>
      </section>

      {/* ---------------- Categorical Hierarchy ---------------- */}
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
        <div className="flex-1 flex flex-col justify-center">
          <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={user.currency} />
        </div>
      </section>
    </div>
  );
}
