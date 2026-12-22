"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserAvatar } from "@/components/UserAvatar";
import { CommandPaletteIconButton } from "@/components/CommandPaletteTrigger";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  IconArchive,
  IconBox,
  IconFlame,
  IconHeart,
  IconHouse,
  IconSparkles,
  IconTag,
  IconArrowDown,
  IconArrowUp,
} from "@/components/icons";
import { formatMoney } from "@/lib/format";

export interface TopNavbarMetrics {
  ownedItems: number;
  totalValueOwned: number;
  purgatoryCount: number;
  purgatoryValue: number;
  declutteredCount: number;
  lifetimeSalesEarnings: number;
  currentQuarter: string;
  currentQuarterNet: number;
  currentQuarterAcquired: number;
  currentQuarterOffloaded: number;
  currency: string;
  /** Money kept by skipping wishlist purchases. */
  avoidedTotal: number;
  /** Wishlist items whose cooldown has finished. */
  wishlistReadyCount: number;
}

interface TopNavbarProps {
  possessiveName: string;
  accountName: string;
  email: string;
  avatarPath?: string | null;
  plan: string;
  metrics: TopNavbarMetrics;
}

function resolveViewMeta(pathname: string, possessiveName: string) {
  if (pathname === "/") {
    return {
      title: `${possessiveName} stuff, at a glance.`,
      icon: <IconHouse width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  if (pathname === "/items" || pathname.startsWith("/items/")) {
    const title =
      pathname === "/items"
        ? "Everything you own"
        : pathname === "/items/new"
        ? "Add an item"
        : pathname.endsWith("/edit")
        ? "Edit item"
        : "Item details";
    return {
      title,
      icon: <IconBox width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  if (pathname === "/purgatory") {
    return {
      title: "Staged for offloading",
      icon: <IconFlame width={16} height={16} />,
      badgeClass: "bg-clay-soft text-clay",
    };
  }
  if (pathname === "/offloaded") {
    return {
      title: "Past possessions",
      icon: <IconArchive width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  if (pathname === "/wishlist") {
    return {
      title: "Wishlist",
      icon: <IconHeart width={16} height={16} />,
      badgeClass: "bg-accent-soft text-accent",
    };
  }
  if (pathname === "/share") {
    return {
      title: "Share",
      icon: <IconSparkles width={16} height={16} />,
      badgeClass: "bg-accent-soft text-accent",
    };
  }
  if (pathname === "/account") {
    return {
      title: "Account options",
      icon: <IconTag width={16} height={16} />,
      badgeClass: "bg-wash text-ink-soft",
    };
  }
  return {
    title: "smpl.",
    icon: null,
    badgeClass: "bg-wash text-ink-soft",
  };
}

export function TopNavbar({
  possessiveName,
  accountName,
  email,
  avatarPath,
  plan,
  metrics,
}: TopNavbarProps) {
  const pathname = usePathname();
  const { title, icon, badgeClass } = resolveViewMeta(pathname, possessiveName);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-shell/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        {/* Left: Mobile brand mark + View icon & title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href="/" className="flex items-center gap-2 shrink-0 lg:hidden">
            <span className="display flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-[17px] leading-none text-brand-fg">
              S
            </span>
          </Link>
          {icon && (
            <span
              className={`hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${badgeClass}`}
            >
              {icon}
            </span>
          )}
          <h1 className="display truncate pb-0.5 text-lg leading-[1.2] tracking-[-0.02em] sm:text-xl lg:text-2xl text-ink">
            {title}
          </h1>
        </div>

        {/* Right: Metrics strip (desktop/tablet) + User PFP & username */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          {/* Compact metrics strip */}
          <div className="hidden md:grid grid-cols-4 divide-x divide-line rounded-xl border border-line bg-card/80 px-1 py-1 text-center shadow-sm">
            <Link
              href="/items"
              className="group px-2.5 py-0.5 block rounded-l-lg hover:bg-wash/70 transition-colors"
              title="View all owned items"
            >
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted group-hover:text-ink transition-colors">
                Owned
              </div>
              <div className="mt-0.5 flex items-baseline justify-center gap-1.5 tabular leading-none">
                <span className="text-sm font-bold text-ink group-hover:text-accent transition-colors">
                  {metrics.ownedItems}
                </span>
                <span className="text-[10px] font-medium text-accent">
                  {formatMoney(metrics.totalValueOwned, metrics.currency)}
                </span>
              </div>
            </Link>

            <Link
              href="/purgatory"
              className="group px-2.5 py-0.5 block hover:bg-wash/70 transition-colors"
              title="View items in purgatory"
            >
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted group-hover:text-clay transition-colors">
                Purgatory
              </div>
              <div className="mt-0.5 flex items-baseline justify-center gap-1.5 tabular leading-none">
                <span className="text-sm font-bold text-clay">{metrics.purgatoryCount}</span>
                <span className="text-[10px] text-muted">
                  {metrics.purgatoryValue > 0
                    ? formatMoney(metrics.purgatoryValue, metrics.currency)
                    : "—"}
                </span>
              </div>
            </Link>

            <Link
              href="/offloaded"
              className="group px-2.5 py-0.5 block hover:bg-wash/70 transition-colors"
              title="View offloaded items"
            >
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted group-hover:text-ink transition-colors">
                Offloaded
              </div>
              <div className="mt-0.5 flex items-baseline justify-center gap-1.5 tabular leading-none">
                <span className="text-sm font-bold text-ink group-hover:text-accent transition-colors">
                  {metrics.declutteredCount}
                </span>
                <span className="text-[10px] font-medium text-accent">
                  {formatMoney(metrics.lifetimeSalesEarnings, metrics.currency)}
                </span>
              </div>
            </Link>

            <div className="px-2.5 py-0.5 block rounded-r-lg">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
                Net ({metrics.currentQuarter})
              </div>
              <div className="mt-0.5 flex items-baseline justify-center gap-1.5 tabular leading-none">
                <Link
                  href="/items?acquired=this_quarter"
                  className={`rounded px-1 text-sm font-bold hover:bg-wash/80 transition-colors ${
                    metrics.currentQuarterNet > 0
                      ? "text-clay"
                      : metrics.currentQuarterNet < 0
                      ? "text-accent"
                      : "text-ink"
                  }`}
                  title={`Filter inventory by acquired in ${metrics.currentQuarter}`}
                >
                  {metrics.currentQuarterNet > 0
                    ? `+${metrics.currentQuarterNet}`
                    : metrics.currentQuarterNet}
                </Link>
                <span className="inline-flex items-center gap-0.5 text-[10px]">
                  <Link
                    href="/items?acquired=this_quarter"
                    className="inline-flex items-center gap-0.5 rounded px-0.5 text-clay hover:bg-clay-soft/60 hover:underline transition-colors"
                    title={`View ${metrics.currentQuarterAcquired} acquired in ${metrics.currentQuarter}`}
                  >
                    <IconArrowUp aria-hidden="true" width={10} height={10} />
                    {metrics.currentQuarterAcquired}
                  </Link>
                  <Link
                    href="/offloaded?quarter=this_quarter"
                    className="inline-flex items-center gap-0.5 rounded px-0.5 text-accent hover:bg-accent-soft/60 hover:underline transition-colors"
                    title={`View ${metrics.currentQuarterOffloaded} offloaded in ${metrics.currentQuarter}`}
                  >
                    <IconArrowDown aria-hidden="true" width={10} height={10} />
                    {metrics.currentQuarterOffloaded}
                  </Link>
                </span>
              </div>
            </div>
          </div>

          {/* Impulse-cooldown loop: money kept + decisions waiting (wide screens) */}
          <Link
            href="/wishlist"
            className="hidden xl:flex items-center gap-2 rounded-xl border border-line bg-card/80 px-3 py-1.5 shadow-sm transition-colors hover:bg-wash/70"
            title="Money not spent by skipping wishlist purchases"
          >
            <IconHeart width={14} height={14} className="text-accent" />
            <div className="text-left leading-none">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">Not spent</div>
              <div className="mt-0.5 text-sm font-bold tabular text-accent">
                {formatMoney(metrics.avoidedTotal, metrics.currency)}
              </div>
            </div>
            {metrics.wishlistReadyCount > 0 ? (
              <span className="rounded-full bg-warn-soft px-1.5 py-0.5 text-[10px] font-bold text-warn">
                {metrics.wishlistReadyCount} ready
              </span>
            ) : null}
          </Link>

          <div className="flex items-center gap-1 lg:hidden">
            <ThemeToggle variant="icon" />
            <CommandPaletteIconButton />
          </div>

          {/* User PFP & Username (mobile/tablet only; desktop shows in sidebar) */}
          <Link
            href="/account"
            className="lg:hidden group flex items-center gap-2 rounded-xl py-1 px-1.5 transition-colors hover:bg-paper"
            title="Account options"
          >
            <UserAvatar name={accountName} email={email} avatarPath={avatarPath} size={32} />
            <div className="hidden sm:flex items-center gap-1.5 min-w-0">
              <span className="max-w-[9rem] truncate text-[13px] font-semibold text-ink group-hover:text-accent transition-colors">
                {accountName}
              </span>
              {plan === "premium" ? (
                <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent">
                  PRO
                </span>
              ) : (
                <span className="rounded bg-wash px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-muted">
                  FREE
                </span>
              )}
            </div>
          </Link>
        </div>
      </div>

      {/* Compact mobile metrics row (< md) */}
      <div className="md:hidden border-t border-line-soft bg-paper/60 px-2 py-1.5">
        <div className="grid grid-cols-4 divide-x divide-line text-center">
          <Link href="/items" className="px-1 block">
            <div className="text-[8px] font-semibold uppercase tracking-wider text-muted">Owned</div>
            <div className="text-xs font-bold tabular text-ink leading-tight">
              {metrics.ownedItems}{" "}
              <span className="text-[9px] font-medium text-accent">
                {formatMoney(metrics.totalValueOwned, metrics.currency)}
              </span>
            </div>
          </Link>
          <Link href="/purgatory" className="px-1 block">
            <div className="text-[8px] font-semibold uppercase tracking-wider text-muted">Purgatory</div>
            <div className="text-xs font-bold tabular text-clay leading-tight">
              {metrics.purgatoryCount}
            </div>
          </Link>
          <Link href="/offloaded" className="px-1 block">
            <div className="text-[8px] font-semibold uppercase tracking-wider text-muted">Offloaded</div>
            <div className="text-xs font-bold tabular text-ink leading-tight">
              {metrics.declutteredCount}
            </div>
          </Link>
          <div className="px-1 block">
            <div className="text-[8px] font-semibold uppercase tracking-wider text-muted">
              Net {metrics.currentQuarter}
            </div>
            <div className="text-xs font-bold tabular leading-tight flex items-center justify-center gap-1">
              <Link href="/items?acquired=this_quarter" className="text-ink">
                {metrics.currentQuarterNet > 0
                  ? `+${metrics.currentQuarterNet}`
                  : metrics.currentQuarterNet}
              </Link>
              <Link href="/items?acquired=this_quarter" className="inline-flex items-center gap-0.5 text-[9px] text-clay">
                <IconArrowUp aria-hidden="true" width={10} height={10} />
                {metrics.currentQuarterAcquired}
              </Link>
              <Link href="/offloaded?quarter=this_quarter" className="inline-flex items-center gap-0.5 text-[9px] text-accent">
                <IconArrowDown aria-hidden="true" width={10} height={10} />
                {metrics.currentQuarterOffloaded}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
