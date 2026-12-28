"use client";

import { useState } from "react";
import { IconSparkles } from "@/components/icons";
import { ShareWinModal } from "@/components/dialogs";
import type { ShareWinStats } from "@/components/ShareWinModal";

export default function ShareSection({ stats }: { stats: ShareWinStats }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 border-t border-line-soft pt-4">
      <h2 className="display text-lg text-ink">Your declutter win</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Share your totals as a picture or a link. Item names, prices and photos are never included.
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary mt-3 px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
      >
        <IconSparkles width={13} height={13} />
        <span>Share win</span>
      </button>
      <ShareWinModal isOpen={open} onClose={() => setOpen(false)} stats={stats} />
    </div>
  );
}
