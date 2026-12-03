import Link from "next/link";
import { buildCategoryHierarchy, getStats } from "@/lib/stats";
import { listItems } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import { QuarterlyChangeChart } from "@/components/ui";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";
import { StatusDonut } from "@/components/StatusDonut";
import { UserAvatar } from "@/components/UserAvatar";
import { IconSparkles } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const username = user.name?.trim() || user.email.split("@")[0] || "User";
  const possessiveName = `${username}'${username.toLowerCase().endsWith("s") ? "" : "s"}`;
  const stats = getStats(user.id);
  const allItems = listItems(user.id);
  const purgatoryItems = allItems.filter((i) => i.status === "purgatory");
  const purgatoryValue = purgatoryItems.reduce((sum, item) => sum + (item.currentValue ?? 0), 0);
  const categoryHierarchy = buildCategoryHierarchy(allItems);

  const goneCount =
    stats.soldItems + stats.donatedItems + stats.disposedItems + stats.closedItems;

  const keptCount = Math.max(0, stats.ownedItems - purgatoryItems.length);
  const noReturnCount = stats.donatedItems + stats.disposedItems + stats.closedItems;
  const statusSlices = [
    { label: "Kept", value: keptCount, stroke: "stroke-accent", dot: "bg-accent" },
    { label: "In purgatory", value: purgatoryItems.length, stroke: "stroke-clay", dot: "bg-clay" },
    { label: "Offloaded (Return)", value: stats.soldItems, stroke: "stroke-ink", dot: "bg-ink" },
    { label: "Offloaded (No Return)", value: noReturnCount, stroke: "stroke-muted", dot: "bg-muted" },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ---------------- Hero + Compact Metrics ---------------- */}
      <header className="animate-rise flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          <Link href="/account" className="hidden sm:block shrink-0 transition-transform hover:scale-105" title="Manage account">
            <UserAvatar
              name={user.name}
              email={user.email}
              avatarPath={user.avatarPath}
              size={52}
              className="ring-2 ring-line"
            />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="eyebrow">Dashboard</p>
              {user.plan === "premium" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                  <IconSparkles width={10} height={10} />
                  Premium
                </span>
              ) : (
                <Link
                  href="/account#subscription"
                  className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted hover:bg-clay-soft hover:text-clay transition-colors"
                  title="Upgrade to unlock premium features"
                >
                  Free Plan · Upgrade
                </Link>
              )}
            </div>
            <h1 className="display mt-0.5 pb-1 text-2xl leading-[1.2] tracking-[-0.02em] sm:text-4xl">
              {possessiveName} stuff, at a glance.
            </h1>
          </div>
        </div>

        {/* Compact single-tile summary aligned right */}
        <div className="card p-1.5 sm:p-2 shadow-sm shrink-0">
          <div className="grid grid-cols-4 divide-x divide-line text-center">
            <Link
              href="/items"
              className="group px-2 sm:px-3 py-1 block rounded-l-lg hover:bg-wash/70 transition-colors"
              title="View all owned items"
            >
              <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-muted group-hover:text-ink transition-colors">
                Owned
              </div>
              <div className="mt-1 text-base sm:text-xl font-bold tabular text-ink leading-none group-hover:text-accent transition-colors">
                {stats.ownedItems}
              </div>
              <div className="mt-1 text-[10px] sm:text-[11px] tabular font-medium text-accent">
                {formatMoney(stats.totalValueOwned, user.currency)}
              </div>
            </Link>
            <Link
              href="/purgatory"
              className="group px-2 sm:px-3 py-1 block hover:bg-wash/70 transition-colors"
              title="View items in purgatory"
            >
              <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-muted group-hover:text-clay transition-colors">
                Purgatory
              </div>
              <div className="mt-1 text-base sm:text-xl font-bold tabular text-clay leading-none">
                {purgatoryItems.length}
              </div>
              <div className="mt-1 text-[10px] sm:text-[11px] tabular text-muted">
                {purgatoryValue > 0 ? formatMoney(purgatoryValue, user.currency) : "—"}
              </div>
            </Link>
            <Link
              href="/offloaded"
              className="group px-2 sm:px-3 py-1 block hover:bg-wash/70 transition-colors"
              title="View decluttered items"
            >
              <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-muted group-hover:text-ink transition-colors">
                Decluttered
              </div>
              <div className="mt-1 text-base sm:text-xl font-bold tabular text-ink leading-none group-hover:text-accent transition-colors">
                {goneCount}
              </div>
              <div className="mt-1 text-[10px] sm:text-[11px] tabular font-medium text-accent">
                {formatMoney(stats.lifetimeSalesEarnings, user.currency)}
              </div>
            </Link>
            <div className="px-2 sm:px-3 py-1 block rounded-r-lg">
              <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-muted">
                Net ({stats.currentQuarter})
              </div>
              <Link
                href="/items?acquired=this_quarter"
                className={`mt-1 inline-block rounded px-1.5 text-base sm:text-xl font-bold tabular leading-none hover:bg-wash/80 transition-colors ${
                  stats.currentQuarterNet > 0 ? "text-clay" : stats.currentQuarterNet < 0 ? "text-accent" : "text-ink"
                }`}
                title={`Filter inventory by acquired in ${stats.currentQuarter}`}
              >
                {stats.currentQuarterNet > 0 ? `+${stats.currentQuarterNet}` : stats.currentQuarterNet}
              </Link>
              <div className="mt-1 text-[10px] sm:text-[11px] tabular text-muted flex items-center justify-center gap-1">
                <Link
                  href="/items?acquired=this_quarter"
                  className="rounded px-1 text-clay hover:bg-clay-soft/60 hover:underline transition-colors"
                  title={`View ${stats.currentQuarterAcquired} acquired in ${stats.currentQuarter}`}
                >
                  ↑{stats.currentQuarterAcquired}
                </Link>
                <Link
                  href="/offloaded?quarter=this_quarter"
                  className="rounded px-1 text-accent hover:bg-accent-soft/60 hover:underline transition-colors"
                  title={`View ${stats.currentQuarterOffloaded} offloaded in ${stats.currentQuarter}`}
                >
                  ↓{stats.currentQuarterOffloaded}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ---------------- Status breakdown & Quarterly growth ---------------- */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="card flex flex-col justify-between p-4 sm:p-5 lg:col-span-4">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="display text-lg">Where your items stand</h2>
            <span className="text-[11px] text-muted">Hover or click</span>
          </div>
          <div className="my-auto py-1">
            <StatusDonut slices={statusSlices} />
          </div>
        </section>

        <section className="card flex flex-col justify-between p-4 sm:p-5 lg:col-span-8">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h2 className="display text-lg">Quarterly growth</h2>
          </div>
          <div className="mt-auto pt-1">
            <QuarterlyChangeChart data={stats.quarterlyChange} />
          </div>
        </section>
      </div>

      {/* ---------------- Categorical Hierarchy ---------------- */}
      <section className="card p-4 sm:p-5">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <div>
            <h2 className="display text-lg">Items by category</h2>
            <p className="text-xs text-muted">
              All items split by category and subcategory.
            </p>
          </div>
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
