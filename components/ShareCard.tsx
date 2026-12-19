"use client";

import { ShareSnapshot } from "@/lib/share-types";
import { ShareWinContent } from "./ShareWinModal";

/**
 * The owner's own share panel: their declutter win report plus the tools
 * to post or link it. Link creation (and regeneration, which really does
 * invalidate the old token) lives inside ShareWinContent.
 */
export function ShareCard({
  snapshot,
  displayName,
}: {
  snapshot: ShareSnapshot;
  displayName: string;
}) {
  return (
    <div className="card border-line bg-paper p-6 shadow-sm sm:p-8 space-y-6">
      <div>
        <h1 className="display text-2xl text-ink">Share your declutter win</h1>
        <p className="mt-1 text-sm text-muted">
          {displayName} — share these numbers, or keep them to yourself.
        </p>
      </div>

      <ShareWinContent
        stats={{
          ownedCount: snapshot.itemsOwned,
          totalOffloaded: snapshot.itemsOffloaded,
          totalRecovered: snapshot.lifetimeRecovered,
          soldCount: snapshot.itemsSold,
          donatedCount: snapshot.itemsDonated,
          userName: displayName,
          currency: snapshot.currency,
        }}
      />

      <p className="border-t border-line-soft pt-5 text-sm text-muted">
        Your image and share card show only these totals — never item names, prices or
        photos. Anyone with a public link can see the totals; use{" "}
        <span className="font-medium text-ink">Regenerate link</span> below to turn the
        old one off.
      </p>
    </div>
  );
}
