"use client";

import Link from "next/link";
import { useState } from "react";
import { ShareWinModal, type ShareWinStats } from "@/components/ShareWinModal";
import { formatShareMoney } from "@/lib/share-types";

interface Props {
  wishlistReady: number;
  /** The oldest cooldown that is ready — the one worth deciding first. */
  topReadyItem: { name: string; price: number | null } | null;
  purgatoryStale: number;
  avoidedTotal: number;
  avoidedCount: number;
  currency: string;
  totalItems: number;
  shareStats: ShareWinStats;
}

const chip =
  "inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent transition-colors";

export function DashboardActionStrip({
  wishlistReady,
  topReadyItem,
  purgatoryStale,
  avoidedTotal,
  avoidedCount,
  currency,
  totalItems,
  shareStats,
}: Props) {
  const [open, setOpen] = useState(false);

  if (totalItems === 0) {
    return (
      <div className="card p-4 text-sm text-muted">
        Nothing here yet. <Link href="/items/new" className="text-accent font-medium hover:underline">Add your first item</Link> to
        start your calm inventory.
      </div>
    );
  }

  const canShare = shareStats.totalOffloaded > 0;
  const hasPending = wishlistReady > 0 || purgatoryStale > 0 || avoidedTotal > 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {hasPending ? (
        <>
          {wishlistReady > 0 && (
            <Link href="/wishlist" className={chip}>
              {wishlistReady} {wishlistReady === 1 ? "cooldown" : "cooldowns"} ready
              {topReadyItem ? (
                <span className="text-muted"> · next: {topReadyItem.name}</span>
              ) : null}
            </Link>
          )}
          {purgatoryStale > 0 && (
            <Link href="/purgatory" className={chip}>
              {purgatoryStale} in purgatory 30+ days
            </Link>
          )}
          {avoidedTotal > 0 && (
            <Link href="/wishlist" className={chip}>
              {formatShareMoney(avoidedTotal, currency)} not spent
              <span className="text-muted">
                {" · "}
                {avoidedCount} skipped
              </span>
            </Link>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">
          Nothing needs deciding right now.{" "}
          <Link href="/wishlist" className="font-medium text-accent hover:underline">
            Add an impulse buy
          </Link>{" "}
          to start a cooldown, or{" "}
          <Link href="/items/new" className="font-medium text-accent hover:underline">
            catalogue something you own
          </Link>
          .
        </p>
      )}
      {canShare && (
        <button type="button" className={chip} onClick={() => setOpen(true)}>
          Share win
        </button>
      )}
      <ShareWinModal isOpen={open} onClose={() => setOpen(false)} stats={shareStats} />
    </div>
  );
}
