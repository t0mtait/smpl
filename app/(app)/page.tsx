import Link from "next/link";
import { getStats } from "@/lib/stats";
import { listItems } from "@/lib/db";
import { formatCategory, formatMoney } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import {
  BarRow,
  QuarterlyChangeChart,
} from "@/components/ui";
import { StatusDonut } from "@/components/StatusDonut";
import { UserAvatar } from "@/components/UserAvatar";
import {
  IconArchive,
  IconBox,
  IconChart,
  IconFlame,
  IconRecycle,
  IconSparkles,
  IconTag,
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
  const top3Categories = stats.topCategories.slice(0, 3);

  const maxCatValue = Math.max(1, ...stats.byCategory.map((c) => c.value));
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

        {/* Desktop / Tablet: Consolidated top tile (double width) + Net items tile below (double width) */}
        <div className="hidden sm:flex sm:flex-col sm:gap-4 sm:h-full">
          {/* Consolidated tile for owned, purgatory, and offloaded */}
          <div className="card p-5 sm:p-6 shadow-sm flex-1 flex flex-col justify-between">
            <div className="grid grid-cols-3 divide-x divide-line h-full items-center">
              <Link href="/items" className="px-4 py-2 group hover:bg-wash/40 rounded-lg transition-colors flex flex-col justify-center h-full">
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
              <Link href="/purgatory" className="px-4 py-2 group hover:bg-wash/40 rounded-lg transition-colors flex flex-col justify-center h-full">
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
              <Link href="/offloaded" className="px-4 py-2 group hover:bg-wash/40 rounded-lg transition-colors flex flex-col justify-center h-full">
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
            </div>
          </div>

          {/* Net items & Top categories tile below it, double its width as well */}
          <div className="card p-5 sm:p-6 shadow-sm flex-1 flex flex-col justify-between">
            <div className="grid grid-cols-2 divide-x divide-line h-full items-center">
              <div className="px-4 py-2 rounded-lg flex flex-col justify-center h-full">
                <Link href="/items?acquired=this_quarter" className="group flex items-center justify-between text-muted hover:text-ink transition-colors" title="View items acquired this quarter">
                  <span className="text-[11px] font-semibold uppercase tracking-wider">Net items ({stats.currentQuarter})</span>
                  <span className="text-muted group-hover:text-ink"><IconChart width={15} height={15} /></span>
                </Link>
                <div className="mt-3 flex items-baseline gap-2.5">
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
              <div className="px-4 py-2 rounded-lg flex flex-col justify-center h-full">
                <Link
                  href="/items?sort=category"
                  className="group flex items-center justify-between text-muted hover:text-ink transition-colors"
                  title="View inventory sorted by category"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider">Top categories</span>
                  <span className="text-muted group-hover:text-ink"><IconTag width={15} height={15} /></span>
                </Link>
                {top3Categories.length === 0 ? (
                  <div className="mt-3 text-xs text-muted">No items tracked yet</div>
                ) : (
                  <div className="mt-2 space-y-0.5">
                    {top3Categories.map((cat, idx) => (
                      <Link
                        key={cat.category}
                        href={`/items?category=${encodeURIComponent(cat.category)}`}
                        className="group/cat flex items-center justify-between text-xs -mx-1.5 px-1.5 py-0.5 rounded-md hover:bg-wash/70 dark:hover:bg-shell/70 transition-colors"
                        title={`Filter inventory by ${formatCategory(cat.category)}`}
                      >
                        <span className="truncate text-ink font-medium flex items-center gap-1.5 min-w-0 group-hover/cat:text-accent transition-colors">
                          <span className="text-muted text-[10px] tabular font-semibold shrink-0">{idx + 1}.</span>
                          <span className="truncate">{formatCategory(cat.category)}</span>
                        </span>
                        <span className="tabular font-semibold text-muted ml-2 shrink-0">
                          {cat.count} {cat.count === 1 ? "item" : "items"}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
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

      {/* ---------------- Quarterly Change & Category breakdown ---------------- */}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
        <section className="card flex flex-col justify-between p-4 sm:p-6 lg:col-span-3">
          <div>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <h2 className="display text-xl">Quarterly growth</h2>
            </div>
          </div>
          <div className="mt-auto pt-2">
            <QuarterlyChangeChart data={stats.quarterlyChange} />
          </div>
        </section>

        <section className="card p-6 lg:col-span-2">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h2 className="display text-xl">Where the value sits</h2>
            <Link
              href="/items?sort=value&direction=desc"
              className="text-xs text-muted hover:text-accent font-medium transition-colors"
              title="View all items sorted by value"
            >
              View all →
            </Link>
          </div>
          <p className="mb-3 text-[13px] text-muted">Click any category to filter inventory</p>
          {stats.byCategory.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Nothing tracked yet.</p>
          ) : (
            <div className="space-y-1">
              {stats.byCategory.slice(0, 6).map((cat, i) => (
                <Link
                  key={cat.category}
                  href={`/items?category=${encodeURIComponent(cat.category)}`}
                  className="group block -mx-2 px-2 py-1.5 rounded-lg hover:bg-wash/70 dark:hover:bg-shell/70 transition-all cursor-pointer"
                  title={`View ${formatCategory(cat.category)} items in inventory`}
                >
                  <BarRow
                    label={formatCategory(cat.category)}
                    value={cat.value}
                    valueDisplay={formatMoney(cat.value, user.currency)}
                    max={maxCatValue}
                    suffix={` · ${cat.count}`}
                    tone={i === 0 ? "clay" : "moss"}
                  />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>


    </div>
  );
}
