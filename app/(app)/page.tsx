import Link from "next/link";
import { buildCategoryHierarchy, getStats } from "@/lib/stats";
import { listItems } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import { QuarterlyChangeChart } from "@/components/ui";
import { CategoryHierarchyChart } from "@/components/CategoryHierarchyChart";
import { StatusDonut } from "@/components/StatusDonut";
import { UserAvatar } from "@/components/UserAvatar";
import {
  IconArchive,
  IconBox,
  IconChart,
  IconFlame,
  IconSparkles,
} from "@/components/icons";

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
    <div className="space-y-4 sm:space-y-10">
      {/* ---------------- Hero ---------------- */}
      <header className="animate-rise flex flex-wrap items-center gap-4 sm:gap-5">
        <Link href="/account" className="hidden sm:block shrink-0 transition-transform hover:scale-105" title="Manage account">
          <UserAvatar
            name={user.name}
            email={user.email}
            avatarPath={user.avatarPath}
            size={56}
            className="ring-2 ring-line"
          />
        </Link>
        <div>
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
          <h1 className="display mt-1 text-3xl leading-[1.1] tracking-[-0.02em] sm:text-5xl">
            {possessiveName} stuff, at a glance.
          </h1>
        </div>
      </header>

      {/* ---------------- Stat tiles beside status chart ---------------- */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Mobile: single compact row for all 4 tiles */}
        <div className="card p-3 sm:hidden shadow-sm">
          <div className="grid grid-cols-4 divide-x divide-line text-center">
            <Link href="/items" className="px-1 py-0.5 block hover:opacity-80">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">Owned</div>
              <div className="mt-1 text-base font-bold tabular text-ink leading-none">{stats.ownedItems}</div>
              <div className="mt-1 text-[9px] tabular font-medium text-accent">{formatMoney(stats.totalValueOwned, user.currency)}</div>
            </Link>
            <Link href="/purgatory" className="px-1 py-0.5 block hover:opacity-80">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">Purgatory</div>
              <div className="mt-1 text-base font-bold tabular text-clay leading-none">{purgatoryItems.length}</div>
              <div className="mt-1 text-[9px] tabular text-muted">{purgatoryValue > 0 ? formatMoney(purgatoryValue, user.currency) : "—"}</div>
            </Link>
            <Link href="/offloaded" className="px-1 py-0.5 block hover:opacity-80">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">Declutter</div>
              <div className="mt-1 text-base font-bold tabular text-ink leading-none">{goneCount}</div>
              <div className="mt-1 text-[9px] tabular font-medium text-accent">{formatMoney(stats.lifetimeSalesEarnings, user.currency)}</div>
            </Link>
            <div className="px-1 py-0.5 block">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">Net Qtr</div>
              <Link href="/items?acquired=this_quarter" className="mt-1 block text-base font-bold tabular text-ink leading-none hover:opacity-80" title="View items acquired this quarter">
                {stats.currentQuarterNet > 0 ? `+${stats.currentQuarterNet}` : stats.currentQuarterNet}
              </Link>
              <div className="mt-1 text-[9px] tabular text-muted flex items-center justify-center gap-1">
                <Link href="/items?acquired=this_quarter" className="hover:text-clay hover:underline" title="View items acquired this quarter">
                  ↑{stats.currentQuarterAcquired}
                </Link>
                <Link href="/offloaded?quarter=this_quarter" className="hover:text-accent hover:underline" title="View items offloaded this quarter">
                  ↓{stats.currentQuarterOffloaded}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop / Tablet: Consolidated single tile for owned, purgatory, decluttered, and net items */}
        <div className="hidden sm:flex sm:h-full">
          <div className="card p-5 sm:p-6 shadow-sm w-full flex flex-col justify-center">
            <div className="grid grid-cols-2 h-full">
              <Link
                href="/items"
                className="p-4 group hover:bg-wash/40 rounded-tl-lg transition-colors flex flex-col justify-center border-r border-b border-line"
              >
                <div className="flex items-center justify-between text-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-wider">Items owned</span>
                  <span className="text-muted group-hover:text-ink"><IconBox width={15} height={15} /></span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="tabular text-3xl sm:text-4xl font-semibold leading-none text-ink">{stats.ownedItems}</span>
                  <span className="tabular text-xs font-medium text-accent" title="Total estimated value">
                    {formatMoney(stats.totalValueOwned, user.currency)}
                  </span>
                </div>
              </Link>

              <Link
                href="/purgatory"
                className="p-4 group hover:bg-wash/40 rounded-tr-lg transition-colors flex flex-col justify-center border-b border-line"
              >
                <div className="flex items-center justify-between text-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-wider">In purgatory</span>
                  <span className="text-clay"><IconFlame width={15} height={15} /></span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="tabular text-3xl sm:text-4xl font-semibold leading-none text-ink">{purgatoryItems.length}</span>
                  {purgatoryValue > 0 && (
                    <span className="tabular text-xs font-medium text-muted">
                      {formatMoney(purgatoryValue, user.currency)}
                    </span>
                  )}
                </div>
              </Link>

              <Link
                href="/offloaded"
                className="p-4 group hover:bg-wash/40 rounded-bl-lg transition-colors flex flex-col justify-center border-r border-line"
              >
                <div className="flex items-center justify-between text-muted">
                  <span className="text-[11px] font-semibold uppercase tracking-wider">Decluttered</span>
                  <span className="text-accent"><IconArchive width={15} height={15} /></span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="tabular text-3xl sm:text-4xl font-semibold leading-none text-ink">{goneCount}</span>
                  <span className="tabular text-xs font-medium text-accent" title="Total sales proceeds">
                    {formatMoney(stats.lifetimeSalesEarnings, user.currency)}
                  </span>
                </div>
              </Link>

              <div className="p-4 rounded-br-lg flex flex-col justify-center">
                <Link
                  href="/items?acquired=this_quarter"
                  className="group flex items-center justify-between text-muted hover:text-ink transition-colors"
                  title="View items acquired this quarter"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider">Net items ({stats.currentQuarter})</span>
                  <span className="text-muted group-hover:text-ink"><IconChart width={15} height={15} /></span>
                </Link>
                <div className="mt-3 flex items-baseline gap-2.5 flex-wrap">
                  <span className={`tabular text-3xl sm:text-4xl font-semibold leading-none ${
                    stats.currentQuarterNet > 0 ? "text-clay" : stats.currentQuarterNet < 0 ? "text-accent" : "text-ink"
                  }`}>
                    {stats.currentQuarterNet > 0 ? `+${stats.currentQuarterNet}` : stats.currentQuarterNet}
                  </span>
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-muted tabular">
                    <Link
                      href="/items?acquired=this_quarter"
                      className="inline-flex items-center text-clay hover:underline underline-offset-2"
                      title={`View ${stats.currentQuarterAcquired} acquired this quarter`}
                    >
                      ↑{stats.currentQuarterAcquired} acquired
                    </Link>
                    <Link
                      href="/offloaded?quarter=this_quarter"
                      className="inline-flex items-center text-accent hover:underline underline-offset-2"
                      title={`View ${stats.currentQuarterOffloaded} offloaded this quarter`}
                    >
                      ↓{stats.currentQuarterOffloaded} offloaded
                    </Link>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ---------------- Status breakdown ---------------- */}
        <section className="card flex flex-col p-4 sm:p-6">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h2 className="display text-xl">Where your items stand</h2>
            <span className="text-xs text-muted">All-time</span>
          </div>
          <p className="hidden sm:block mb-4 text-[13px] text-muted">Every item you have tracked, by current status.</p>
          <StatusDonut slices={statusSlices} />
        </section>
      </div>

      {/* ---------------- Quarterly Change ---------------- */}
      <section className="card flex flex-col justify-between p-4 sm:p-6">
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h2 className="display text-xl">Quarterly growth</h2>
          </div>
        </div>
        <div className="mt-auto pt-2">
          <QuarterlyChangeChart data={stats.quarterlyChange} />
        </div>
      </section>

      {/* ---------------- Categorical Hierarchy ---------------- */}
      <section className="card p-4 sm:p-6">
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h2 className="display text-xl">Items by category</h2>
          <Link
            href="/items?sort=category"
            className="text-xs text-muted hover:text-accent font-medium transition-colors"
            title="View all items sorted by category"
          >
            View all →
          </Link>
        </div>
        <p className="mb-4 text-[13px] text-muted">
          Hierarchical view of all items split by category and subcategory.
        </p>
        <CategoryHierarchyChart hierarchy={categoryHierarchy} currency={user.currency} />
      </section>


    </div>
  );
}
