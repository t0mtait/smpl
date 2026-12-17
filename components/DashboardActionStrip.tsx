"use client";

import Link from "next/link";
import { useState } from "react";
import { ShareWinModal, type ShareWinStats } from "@/components/ShareWinModal";
import { formatShareMoney } from "@/lib/share-types";

interface Props {
  wishlistReady: number;
  purgatoryStale: number;
  avoidedTotal: number;
  currency: string;
  totalItems: number;
  shareStats: ShareWinStats;
}

const chip =
  "inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent transition-colors";

export function DashboardActionStrip({
  wishlistReady,
  purgatoryStale,
  avoidedTotal,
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
  const hasAny = wishlistReady > 0 || purgatoryStale > 0 || avoidedTotal > 0 || canShare;
  if (!hasAny) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {wishlistReady > 0 && (
        <Link href="/wishlist" className={chip}>
          {wishlistReady} wishlist {wishlistReady === 1 ? "item" : "items"} ready to decide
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
        </Link>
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
