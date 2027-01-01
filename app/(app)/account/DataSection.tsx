"use client";

import { useState } from "react";
import { IconExport, IconSparkles } from "@/components/icons";
import { ShareWinModal } from "@/components/dialogs";
import type { ShareWinStats } from "@/components/ShareWinModal";
import RestoreBackup from "./RestoreBackup";
import RecentlyDeleted, { type DeletedEntry } from "./RecentlyDeleted";

/** Taking data out, putting it back and sharing the totals. */
export default function DataSection({
  isPro,
  deletedItems,
  shareStats,
}: {
  isPro: boolean;
  deletedItems: DeletedEntry[];
  shareStats: ShareWinStats;
}) {
  const [sharing, setSharing] = useState(false);
  return (
    <div className="mt-4 border-t border-line-soft pt-4">
      <div className="flex flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-stretch">
        <a href="/api/export?type=json" download className="btn-secondary px-3.5 py-1.5 text-xs">
          <IconExport width={13} height={13} />
          <span>Download my data</span>
        </a>
        <RestoreBackup />
        {isPro ? (
          <a href="/api/export" download className="btn-secondary px-3.5 py-1.5 text-xs">
            <IconExport width={13} height={13} />
            <span>Export spreadsheets</span>
          </a>
        ) : null}
        <button type="button" onClick={() => setSharing(true)} className="btn-secondary px-3.5 py-1.5 text-xs">
          <IconSparkles width={13} height={13} />
          <span>Share win</span>
        </button>
      </div>
      <RecentlyDeleted items={deletedItems} />
      <ShareWinModal isOpen={sharing} onClose={() => setSharing(false)} stats={shareStats} />
    </div>
  );
}
