"use client";

import Link from "next/link";
import type { WishlistItem } from "@/lib/db";
import { IconArrowRight, IconCheck } from "@/components/icons";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";

export function CooldownBanner({
  ready,
  onBuy,
  onSkip,
}: {
  ready: WishlistItem[];
  onBuy: (item: WishlistItem) => void;
  onSkip: (item: WishlistItem) => void;
}) {
  if (ready.length === 0) return null;
  return (
    <div className="rounded-xl border border-accent/40 bg-accent-soft/50 px-4 py-3 text-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-ink">
            {ready.length === 1
              ? `${ready[0].cooldownDays ?? DEFAULT_COOLDOWN_DAYS} days passed — still want "${ready[0].name}"?`
              : `${ready.length} items finished their cooldown — ready to decide`}
          </p>
          <p className="text-xs text-muted">Buy it on purpose, or skip it to add its price to your money-not-spent total.</p>
        </div>
        {ready.length === 1 && (
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => onBuy(ready[0])} className="btn-primary px-3 py-1.5 text-xs">Bought it</button>
            <button type="button" onClick={() => onSkip(ready[0])} className="btn-secondary px-3 py-1.5 text-xs">Skip it</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function ConvertedNotice({ notice }: { notice: { name: string; id: number } }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm text-accent">
      <div className="flex items-center gap-2">
        <IconCheck width={18} height={18} />
        <span><strong>{notice.name}</strong> was moved to your inventory!</span>
      </div>
      <Link href={`/items/${notice.id}`} className="inline-flex items-center gap-1 font-semibold underline hover:text-accent-solid">View item <IconArrowRight aria-hidden="true" /></Link>
    </div>
  );
}
