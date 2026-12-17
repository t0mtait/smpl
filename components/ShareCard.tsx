"use client";

import { useState } from "react";
import { ShareSnapshot, formatShareMoney, formatShareNumber } from "@/lib/share-types";
import { ShareWinContent } from "./ShareWinModal";

/**
 * The owner's own share panel: their declutter win report plus the tools
 * to post or link it.
 *
 * The share link is fetched from /api/share, which mints the account's
 * random token on first use. Nothing is shown until the link exists, so
 * the page cannot display a URL that 404s.
 */
export function ShareCard({
  snapshot,
  displayName,
}: {
  snapshot: ShareSnapshot;
  displayName: string;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function makeLink() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/share", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { url: string };
      setLink(data.url);
    } catch {
      setError("Could not create a share link");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy — select the link and copy it manually");
    }
  }

  async function nativeShare() {
    if (!link) return;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({
          title: "smpl.",
          text: `I own ${formatShareNumber(snapshot.itemsOwned)} items, have let go of ${formatShareNumber(snapshot.itemsOffloaded)} things, and got ${formatShareMoney(snapshot.lifetimeRecovered, snapshot.currency)} back.`,
          url: link,
        });
        return;
      } catch {
        // The user dismissed the share sheet — fall through to copying.
      }
    }
    copy();
  }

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
        }}
      />

      <div className="border-t border-line-soft pt-5">
        <p className="text-sm text-muted mb-3">
          Your image and share card show only these totals — never item names, prices or
          photos.
        </p>
        {!link ? (
          <button
            type="button"
            onClick={makeLink}
            disabled={busy}
            className="btn-secondary w-full sm:w-auto disabled:opacity-60"
          >
            {busy ? "Creating…" : "Or create a share link"}
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-wash/60 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{link}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={nativeShare} className="btn-primary">
                Share
              </button>
              <button type="button" onClick={copy} className="btn-secondary">
                {copied ? "Copied!" : "Copy link"}
              </button>
            </div>
            <p className="text-xs text-muted">
              Anyone with this link can see these totals. Regenerate it any time
              by creating a new card.
            </p>
          </div>
        )}

        {error && <p className="mt-3 text-sm text-clay">{error}</p>}
      </div>
    </div>
  );
}
